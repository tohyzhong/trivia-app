import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { setError } from "../../src/redux/errorSlice";
import {
  callsTo,
  failure,
  json,
  openQueue,
  queueOf,
  renderWithProviders,
  signInAdmin,
  waitingClassic as pending
} from "./adminDashboardHarness";

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

describe("the admin question dashboard tells the truth", () => {
  beforeEach(signInAdmin);

  it("keeps the waiting grid on screen while a search is running", async () => {
    let finishSearch;
    await openQueue(
      [pending],
      new Promise((resolve) => {
        finishSearch = resolve;
      })
    );

    fireEvent.change(screen.getByPlaceholderText(/Search by Questions/), {
      target: { value: "two" }
    });

    expect(await screen.findByText("Searching...")).toBeInTheDocument();
    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    expect(screen.queryByText("Loading...")).not.toBeInTheDocument();

    finishSearch(json([]));
    await waitFor(() =>
      expect(screen.queryByText("Searching...")).not.toBeInTheDocument()
    );
  });

  it("closes the detail panel once the question is approved", async () => {
    await openQueue(
      [pending],
      json({ message: "Question approved successfully." })
    );
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    await screen.findByText(/Edit/);
    fireEvent.change(document.querySelector(".category-select"), {
      target: { value: "General" }
    });

    fireEvent.click(screen.getByText("Approve"));

    await waitFor(() =>
      expect(screen.queryByText(/Edit/)).not.toBeInTheDocument()
    );
    expect(screen.queryByText(/Delete/)).not.toBeInTheDocument();
  });

  it("closes the detail panel once the question is rejected", async () => {
    await openQueue([pending], json({ message: "Question rejected." }));
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    await screen.findByText(/Edit/);

    fireEvent.click(screen.getByText("Reject"));
    fireEvent.click(await screen.findByTestId("reject-button"));

    await waitFor(() =>
      expect(screen.queryByText(/Edit/)).not.toBeInTheDocument()
    );
  });

  it("words the delete confirmation as Delete, not Reject", async () => {
    await openQueue([pending]);
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    fireEvent.click(await screen.findByText(/Delete/));

    expect(
      await screen.findByRole("button", { name: "Delete" })
    ).toHaveAttribute("data-testid", "delete-button");
    expect(screen.queryByTestId("reject-button")).not.toBeInTheDocument();
  });

  it("does not approve a Community question until a real category is chosen", async () => {
    await openQueue([{ ...pending, category: "Community" }]);
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    fireEvent.click(await screen.findByText(/Edit/));
    fireEvent.click(await screen.findByText("Cancel"));

    fireEvent.click(screen.getByText("Approve"));

    await waitFor(() =>
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Please select a category.",
        success: false
      })
    );
    expect(callsTo("/approve-classic")).toHaveLength(0);
  });

  it("shows a failed search as an error, not as an empty result", async () => {
    await openQueue([pending], failure("Search is unavailable."));

    fireEvent.change(screen.getByPlaceholderText(/Search by Questions/), {
      target: { value: "two" }
    });

    await waitFor(() =>
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Search is unavailable.",
        success: false
      })
    );
  });

  describe("when the waiting queue cannot be loaded", () => {
    it("says so with a retry, never that the queue is empty", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(failure("Queue is unavailable."));

      renderWithProviders();

      // The page fades in from opacity 0, so the message is visible once the fade has run.
      const message = await screen.findByText("Queue is unavailable.");
      await waitFor(() => expect(message).toBeVisible());
      expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
      expect(
        screen.queryByText("You have no unapproved questions.")
      ).not.toBeInTheDocument();
    });

    it("loads the queue when the moderator retries", async () => {
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce(failure("Queue is unavailable."))
        .mockResolvedValueOnce(queueOf([pending]));

      renderWithProviders();
      fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

      expect(await screen.findByText("What is 2 + 2?")).toBeVisible();
      expect(
        screen.queryByText("Queue is unavailable.")
      ).not.toBeInTheDocument();
    });
  });
});

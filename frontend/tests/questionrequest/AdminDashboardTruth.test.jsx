import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, fireEvent, act } from "@testing-library/react";
import { setError } from "../../src/redux/errorSlice";
import {
  callsTo,
  failure,
  json,
  mockKnowledgeQuestions,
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

const typeSearch = (value) =>
  fireEvent.change(screen.getByPlaceholderText(/Search by Questions/), {
    target: { value }
  });
const listed = () =>
  [...document.querySelectorAll(".search-result-item")].map(
    (item) => item.textContent
  );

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
    expect(setError).toHaveBeenCalledWith({
      errorMessage: "Question rejected successfully.",
      success: true
    });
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
    expect(listed()).toEqual([]);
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

describe("deleting a waiting question", () => {
  beforeEach(signInAdmin);

  it("sends a deletion with the typed reason and closes the detail panel", async () => {
    await openQueue([{ ...pending, approved: false }], json({}));
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    fireEvent.click(await screen.findByText(/Delete/));
    fireEvent.change(
      await screen.findByPlaceholderText(/Optional: Add a brief explanation/),
      { target: { value: "asked twice" } }
    );

    fireEvent.click(screen.getByTestId("delete-button"));

    await waitFor(() =>
      expect(screen.queryByText(/Edit/)).not.toBeInTheDocument()
    );
    const [[url, request]] = callsTo("/delete-");
    expect(url).toBe("http://api.test/api/questions/delete-classic/2");
    expect(request).toMatchObject({
      method: "DELETE",
      body: JSON.stringify({ reason: "asked twice" })
    });
  });

  it.each([
    ["classic", "What is 2 + 2?"],
    ["knowledge", "image.jpg"]
  ])(
    "takes a deleted waiting %s question out of the queue",
    async (type, shown) => {
      const waiting = { ...mockKnowledgeQuestions[0], approved: false };
      await openQueue(
        [{ ...pending, approved: false }],
        ...(type === "knowledge" ? [queueOf([waiting])] : []),
        json({})
      );
      if (type === "knowledge")
        fireEvent.click(screen.getAllByText("Knowledge")[1]);
      fireEvent.click(await screen.findByText(shown));
      fireEvent.click(await screen.findByText(/Delete/));

      fireEvent.click(await screen.findByTestId("delete-button"));

      await waitFor(() =>
        expect(screen.queryByText(shown)).not.toBeInTheDocument()
      );
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Deleted successfully!",
        success: true
      });
    }
  );
});

describe("the list of found questions", () => {
  beforeEach(signInAdmin);

  const stored = (id, question) => ({
    ...pending,
    _id: id,
    question,
    approved: true
  });
  const two = [stored("8", "First found"), stored("9", "Second found")];

  // The waiting queue, then a search that finds `two`, with the first one opened.
  const openFirstFound = async (...replies) => {
    await openQueue([pending], json(two), ...replies);
    typeSearch("found");
    fireEvent.click(await screen.findByText("First found"));
  };

  it("starts with an empty search box and nothing listed", async () => {
    await openQueue([pending]);

    expect(screen.getByPlaceholderText(/Search by Questions/)).toHaveValue("");
    expect(listed()).toEqual([]);
  });

  it("asks the server nothing for a search of only spaces", async () => {
    await openQueue([pending]);

    typeSearch("   ");

    expect(callsTo("/search-")).toHaveLength(0);
  });

  it("shows a saved edit on that question and leaves the other alone", async () => {
    await openFirstFound(json({}));
    fireEvent.click(await screen.findByText(/Edit/));
    fireEvent.change(
      document.querySelector(".question-details-request textarea"),
      { target: { value: "First, corrected" } }
    );

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() =>
      expect(listed()).toEqual(["First, corrected", "Second found"])
    );
  });

  it("drops a deleted question, keeps the other and says it was deleted", async () => {
    await openFirstFound(json({}));
    fireEvent.click(await screen.findByText(/Delete/));

    fireEvent.click(await screen.findByTestId("delete-button"));

    await waitFor(() => expect(listed()).toEqual(["Second found"]));
    expect(setError).toHaveBeenCalledWith({
      errorMessage: "Deleted successfully!",
      success: true
    });
  });

  // Typing in the search box closes the detail panel; the delete confirmation stays open.
  it.each(["classic", "knowledge"])(
    "deletes the %s question it asked about after the panel has closed",
    async (type) => {
      // Knowledge search results are listed by their answer.
      const found =
        type === "classic"
          ? two
          : two.map((q) => ({ ...q, type, correctOption: q.question }));
      await openQueue([pending], json(found), json(found), json({}));
      if (type === "knowledge")
        fireEvent.click(screen.getAllByText("Knowledge")[0]);
      typeSearch("found");
      fireEvent.click(await screen.findByText("First found"));
      fireEvent.click(await screen.findByText(/Delete/));
      await act(async () => typeSearch("founds"));
      expect(screen.queryByText(/Edit/)).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId("delete-button"));

      expect(callsTo("/delete-").map(([url]) => url)).toEqual([
        `http://api.test/api/questions/delete-${type}/8`
      ]);
      await waitFor(() => expect(listed()).toEqual(["Second found"]));
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Deleted successfully!",
        success: true
      });
    }
  );
});

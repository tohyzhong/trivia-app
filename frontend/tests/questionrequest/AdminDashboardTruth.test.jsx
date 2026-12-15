import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { setError } from "../../src/redux/errorSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";

ModuleRegistry.registerModules([AllCommunityModule]);

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

const pending = {
  _id: "2",
  question: "What is 2 + 2?",
  options: ["1", "2", "3", "4"],
  correctOption: 4,
  explanation: "2 + 2 = 4",
  category: "General",
  difficulty: 1,
  createdBy: "user1",
  type: "classic"
};

const json = (body) => ({ ok: true, json: async () => body });
const queueOf = (question) =>
  json({ questions: [question], categories: ["General"] });

const open = async (question, ...replies) => {
  global.fetch = vi.fn().mockResolvedValueOnce(queueOf(question));
  replies.forEach((reply) => global.fetch.mockResolvedValueOnce(reply));
  render(
    <Provider store={store}>
      <MemoryRouter>
        <AdminApprovalDashboard />
      </MemoryRouter>
    </Provider>
  );
  await screen.findByText(question.question);
};

const callsTo = (path) =>
  global.fetch.mock.calls.filter(([url]) => url.includes(path));

describe("the admin question dashboard tells the truth", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    store.dispatch(
      setUser({
        username: "testuser",
        email: "test@test.com",
        verified: true,
        chatBan: false,
        gameBan: false,
        role: "admin"
      })
    );
  });

  it("keeps the waiting grid on screen while a search is running", async () => {
    let finishSearch;
    await open(
      pending,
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
    await open(pending, json({ message: "Question approved successfully." }));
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
    await open(pending, json({ message: "Question rejected." }));
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    await screen.findByText(/Edit/);

    fireEvent.click(screen.getByText("Reject"));
    fireEvent.click(await screen.findByTestId("reject-button"));

    await waitFor(() =>
      expect(screen.queryByText(/Edit/)).not.toBeInTheDocument()
    );
  });

  it("words the delete confirmation as Delete, not Reject", async () => {
    await open(pending);
    fireEvent.click(screen.getByText("What is 2 + 2?"));
    fireEvent.click(await screen.findByText(/Delete/));

    expect(
      await screen.findByRole("button", { name: "Delete" })
    ).toHaveAttribute("data-testid", "delete-button");
    expect(screen.queryByTestId("reject-button")).not.toBeInTheDocument();
  });

  it("does not approve a Community question until a real category is chosen", async () => {
    await open({ ...pending, category: "Community" });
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
    await open(pending, {
      ok: false,
      status: 500,
      json: async () => ({ message: "Search is unavailable." })
    });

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
    const renderDashboard = () =>
      render(
        <Provider store={store}>
          <MemoryRouter>
            <AdminApprovalDashboard />
          </MemoryRouter>
        </Provider>
      );

    it("says so with a retry, never that the queue is empty", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ message: "Queue is unavailable." })
      });

      renderDashboard();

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
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          json: async () => ({ message: "Queue is unavailable." })
        })
        .mockResolvedValueOnce(queueOf(pending));

      renderDashboard();
      fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

      expect(await screen.findByText("What is 2 + 2?")).toBeVisible();
      expect(
        screen.queryByText("Queue is unavailable.")
      ).not.toBeInTheDocument();
    });
  });
});

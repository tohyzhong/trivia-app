import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";

ModuleRegistry.registerModules([AllCommunityModule]);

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
const found = (id, question) => ({ ...pending, _id: id, question });

const json = (body) => ({ ok: true, json: async () => body });
const failure = (message) => ({
  ok: false,
  status: 500,
  json: async () => ({ message })
});
const queue = (questions) => json({ questions, categories: ["General"] });

const deferred = () => {
  let settle;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });
  return { promise, settle: (reply) => act(async () => settle(reply)) };
};

const renderDashboard = () =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <AdminApprovalDashboard />
      </MemoryRouter>
    </Provider>
  );

const search = (value) =>
  fireEvent.change(screen.getByPlaceholderText(/Search by Questions/), {
    target: { value }
  });

describe("the admin dashboard keeps only the latest answer", () => {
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

  describe("search", () => {
    const openWith = async (...replies) => {
      global.fetch = vi.fn().mockResolvedValueOnce(queue([pending]));
      replies.forEach((reply) => global.fetch.mockReturnValueOnce(reply));
      renderDashboard();
      await screen.findByText("What is 2 + 2?");
    };

    it("shows the results of the latest query when an older answer arrives last", async () => {
      const first = deferred();
      const second = deferred();
      await openWith(first.promise, second.promise);

      search("a");
      search("ab");
      await second.settle(json([found("8", "Result for ab")]));
      await first.settle(json([found("7", "Result for a")]));

      expect(screen.getByText("Result for ab")).toBeInTheDocument();
      expect(screen.queryByText("Result for a")).not.toBeInTheDocument();
    });

    it("keeps the searching message until the latest query answers", async () => {
      const first = deferred();
      const second = deferred();
      await openWith(first.promise, second.promise);

      search("a");
      search("ab");
      await first.settle(json([]));
      expect(screen.getByText("Searching...")).toBeInTheDocument();

      await second.settle(json([]));
      expect(screen.queryByText("Searching...")).not.toBeInTheDocument();
    });

    it("shows no results after the box is cleared while a search was running", async () => {
      const first = deferred();
      await openWith(first.promise);

      search("a");
      search("");
      await first.settle(json([found("7", "Result for a")]));

      expect(screen.queryByText("Result for a")).not.toBeInTheDocument();
      expect(screen.queryByText("Searching...")).not.toBeInTheDocument();
    });

    it("drops the old results when the new search fails", async () => {
      await openWith(
        Promise.resolve(json([found("7", "Result for two")])),
        Promise.resolve(failure("Search is unavailable."))
      );

      search("two");
      await screen.findByText("Result for two");
      search("twox");

      await act(async () => {});
      expect(screen.queryByText("Result for two")).not.toBeInTheDocument();
    });
  });

  describe("queue", () => {
    const toKnowledge = () =>
      fireEvent.click(
        screen.getAllByRole("button", { name: "Knowledge" }).pop()
      );

    it("does not say the queue is empty while the new list is still loading", async () => {
      const classic = deferred();
      const knowledge = deferred();
      global.fetch = vi
        .fn()
        .mockReturnValueOnce(classic.promise)
        .mockReturnValueOnce(knowledge.promise);
      renderDashboard();

      toKnowledge();
      await classic.settle(queue([pending]));

      expect(screen.getByText("Loading...")).toBeInTheDocument();
      expect(
        screen.queryByText("You have no unapproved questions.")
      ).not.toBeInTheDocument();

      await knowledge.settle(queue([]));
      expect(
        screen.getByText("You have no unapproved questions.")
      ).toBeInTheDocument();
    });

    it("does not show the failure of a list that was left", async () => {
      const classic = deferred();
      const knowledge = deferred();
      global.fetch = vi
        .fn()
        .mockReturnValueOnce(classic.promise)
        .mockReturnValueOnce(knowledge.promise);
      renderDashboard();

      toKnowledge();
      await classic.settle(failure("Classic queue is unavailable."));
      await knowledge.settle(queue([]));

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("words a reply it cannot read as a load failure, not as program text", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(json(null));

      renderDashboard();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Failed to load the waiting questions."
      );
    });
  });

  it("approves into the category the dropdown shows", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(queue([pending]))
      .mockResolvedValueOnce(json({}));
    renderDashboard();
    await screen.findByText("What is 2 + 2?");

    fireEvent.click(screen.getByText("Approve"));

    await act(async () => {});
    const [url, init] = global.fetch.mock.calls[1];
    expect(url).toContain("/api/questions/approve-classic/2");
    expect(JSON.parse(init.body)).toEqual({
      category: "General",
      difficulty: 1
    });
  });
});

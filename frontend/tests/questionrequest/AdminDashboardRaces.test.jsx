import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import {
  failure,
  json,
  openQueue,
  queueOf,
  renderWithProviders,
  signInAdmin,
  waitingClassic as pending
} from "./adminDashboardHarness";

const found = (id, question) => ({ ...pending, _id: id, question });

const deferred = () => {
  let settle;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });
  return { promise, settle: (reply) => act(async () => settle(reply)) };
};

const search = (value) =>
  fireEvent.change(screen.getByPlaceholderText(/Search by Questions/), {
    target: { value }
  });

describe("the admin dashboard keeps only the latest answer", () => {
  beforeEach(signInAdmin);

  describe("search", () => {
    it("drops the answer of a search started under the other question type", async () => {
      const slow = deferred();
      await openQueue([pending], slow.promise);
      search("two");

      // The first "Knowledge" button is the search's own, the second the waiting queue's.
      fireEvent.click(screen.getAllByText("Knowledge")[0]);
      await slow.settle(json([found("9", "A classic answer")]));

      expect(document.querySelectorAll(".search-result-item")).toHaveLength(0);
      expect(screen.getByPlaceholderText(/Search by Questions/)).toHaveValue(
        ""
      );
    });

    it("shows the results of the latest query when an older answer arrives last", async () => {
      const first = deferred();
      const second = deferred();
      await openQueue([pending], first.promise, second.promise);

      search("a");
      search("ab");
      await second.settle(json([found("8", "Result for ab")]));
      await first.settle(json([found("7", "Result for a")]));

      expect(screen.getByText("Result for ab")).toBeInTheDocument();
      expect(screen.queryByText("Result for a")).not.toBeInTheDocument();
    });

    it("keeps the newer results, and no error, when an older search fails late", async () => {
      const first = deferred();
      const second = deferred();
      await openQueue([pending], first.promise, second.promise);
      store.dispatch(clearError());

      search("a");
      search("ab");
      await second.settle(json([found("8", "Result for ab")]));
      await first.settle(failure("Search is unavailable."));

      expect(screen.getByText("Result for ab")).toBeInTheDocument();
      expect(store.getState().error.errorMessage).toBeNull();
    });

    it("keeps the searching message until the latest query answers", async () => {
      const first = deferred();
      const second = deferred();
      await openQueue([pending], first.promise, second.promise);

      search("a");
      search("ab");
      await first.settle(json([]));
      expect(screen.getByText("Searching...")).toBeInTheDocument();

      await second.settle(json([]));
      expect(screen.queryByText("Searching...")).not.toBeInTheDocument();
    });

    it("shows no results after the box is cleared while a search was running", async () => {
      const first = deferred();
      await openQueue([pending], first.promise);

      search("a");
      search("");
      await first.settle(json([found("7", "Result for a")]));

      expect(screen.queryByText("Result for a")).not.toBeInTheDocument();
      expect(screen.queryByText("Searching...")).not.toBeInTheDocument();
    });

    it("drops the old results when the new search fails", async () => {
      await openQueue(
        [pending],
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
      renderWithProviders();

      toKnowledge();
      await classic.settle(queueOf([pending]));

      expect(screen.getByText("Loading...")).toBeInTheDocument();
      expect(
        screen.queryByText("You have no unapproved questions.")
      ).not.toBeInTheDocument();

      await knowledge.settle(queueOf([]));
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
      renderWithProviders();

      toKnowledge();
      await classic.settle(failure("Classic queue is unavailable."));
      await knowledge.settle(queueOf([]));

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("words a reply it cannot read as a load failure, not as program text", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce(json(null));

      renderWithProviders();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Failed to load the waiting questions."
      );
    });
  });

  it("approves into the category the dropdown shows", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(queueOf([pending]))
      .mockResolvedValueOnce(json({}));
    renderWithProviders();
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

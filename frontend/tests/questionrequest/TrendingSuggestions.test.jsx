import "@testing-library/jest-dom";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import AdminApprovalDashboard from "../../src/components/questionrequest/AdminApprovalDashboard";
import KnowledgeQuestionSubmissionForm from "../../src/components/questionrequest/KnowledgeQuestionSubmissionForm";
import {
  failure,
  json,
  queueOf,
  renderWithProviders,
  signInAdmin
} from "./adminDashboardHarness";

const trend = (rank, name, known = false, screen) => ({
  _id: `t${rank}`,
  name,
  rank,
  status: "new",
  known,
  firstSeenAt: "2026-01-01T00:00:00Z",
  ...(screen && { screen })
});
const BOYFRIEND = trend(1, "Distracted Boyfriend", true);
const BUTTONS = trend(3, "Two Buttons");

const listed = (trends = [], more = {}) => ({
  trends,
  hasMore: false,
  enabled: true,
  ...more
});

// The server behind the tab: `lists` gives the reply of one query string.
const serve = (lists = {}) => {
  const server = { lists, onPost: () => json({ message: "Done." }) };
  global.fetch = vi.fn(async (url, options) => {
    if (options?.method === "POST") return server.onPost();
    if (!url.includes("/admin/trends")) return queueOf([]);
    const reply = server.lists[new URL(url).search] ?? listed();
    return typeof reply === "function" ? reply() : json(reply);
  });
  return server;
};
const FIRST = "?page=0&showKnown=false&showUnsafe=false";
const ALL = "?page=0&showKnown=true&showUnsafe=false";
const UNSAFE = "?page=0&showKnown=false&showUnsafe=true";

const asked = () =>
  global.fetch.mock.calls
    .filter(
      ([url, options]) =>
        options?.method !== "POST" && url.includes("/admin/trends")
    )
    .map(([url]) => new URL(url).search);
const posted = () =>
  global.fetch.mock.calls
    .filter(([, options]) => options?.method === "POST")
    .map(([url]) => url.split("/admin/trends/")[1]);
const toast = () => store.getState().error.errorMessage;
const rowOf = async (name) =>
  within((await screen.findByText(name)).closest("tr"));
const button = (row, name) => row.getByRole("button", { name });
const toggle = () =>
  screen.getByRole("checkbox", {
    name: "Show names that are already answers"
  });

const Where = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const open = () => {
  renderWithProviders(
    <>
      <Routes>
        <Route
          path="/question-request/knowledge"
          element={<KnowledgeQuestionSubmissionForm />}
        />
        <Route path="*" element={<AdminApprovalDashboard />} />
      </Routes>
      <Where />
    </>
  );
  fireEvent.click(screen.getByRole("tab", { name: "Trending" }));
};

beforeEach(() => {
  signInAdmin();
  store.dispatch(clearError());
});

describe("the trending names", () => {
  it("are listed by rank, those already in the bank marked", async () => {
    serve({ [FIRST]: listed([BOYFRIEND, BUTTONS]) });
    open();

    const first = await rowOf("Distracted Boyfriend");
    expect(first.getAllByRole("cell")[0]).toHaveTextContent("1");
    expect(first.getByText("Already in the bank")).toBeInTheDocument();
    const other = await rowOf("Two Buttons");
    expect(other.getAllByRole("cell")[0]).toHaveTextContent("3");
    expect(other.queryByText("Already in the bank")).toBeNull();
  });

  it("include the answers already known when the switch is turned on", async () => {
    serve({ [FIRST]: listed([BUTTONS]), [ALL]: listed([BOYFRIEND, BUTTONS]) });
    open();
    await rowOf("Two Buttons");

    fireEvent.click(toggle());

    await rowOf("Distracted Boyfriend");
    expect(asked()).toEqual([FIRST, ALL]);
  });

  it("shows a row's screen, and an unscreened row as unscreened", async () => {
    const screened = trend(1, "Two Buttons", false, {
      meme: true,
      safe: true,
      relevance: 0.8,
      at: "2026-01-01T05:00:00Z"
    });
    serve({ [FIRST]: listed([screened, trend(2, "Drake")]) });
    open();

    const row = await rowOf("Two Buttons");
    expect(row.getByText("Meme · Safe · 80%")).toBeInTheDocument();
    expect((await rowOf("Drake")).getByText("Unscreened")).toBeInTheDocument();
  });

  it("includes unsafe rows only when the unsafe switch is turned on", async () => {
    const unsafe = trend(1, "Two Buttons", false, {
      meme: true,
      safe: false,
      relevance: 0.5,
      at: "2026-01-01T05:00:00Z"
    });
    serve({ [FIRST]: listed(), [UNSAFE]: listed([unsafe]) });
    open();
    await screen.findByText("No new trending names right now.");

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Show unsafe suggestions" })
    );

    const row = await rowOf("Two Buttons");
    expect(row.getByText("Meme · Unsafe · 50%")).toBeInTheDocument();
    expect(asked()).toEqual([FIRST, UNSAFE]);
  });

  it("grow by a page with Load more, without a row twice", async () => {
    serve({
      [FIRST]: listed([BOYFRIEND], { hasMore: true }),
      "?page=1&showKnown=false&showUnsafe=false": listed([BOYFRIEND, BUTTONS])
    });
    open();
    await rowOf("Distracted Boyfriend");

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    await rowOf("Two Buttons");
    expect(screen.getAllByText("Distracted Boyfriend")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  const more = () => screen.getByRole("button", { name: "Load more" });
  const DRAKE = trend(2, "Drake");

  it("skip none when a row was decided between two loads", async () => {
    const server = serve({
      [FIRST]: listed([BOYFRIEND, DRAKE], { hasMore: true })
    });
    open();
    await rowOf("Drake");
    // Another admin decides the first: what led the second page moves to the first.
    server.lists[FIRST] = listed([DRAKE, BUTTONS], { hasMore: true });
    server.lists["?page=1&showKnown=false&showUnsafe=false"] = listed([
      trend(4, "Change")
    ]);

    fireEvent.click(more());

    await rowOf("Change");
    expect(screen.getByText("Two Buttons")).toBeInTheDocument();
    expect(screen.queryByText("Distracted Boyfriend")).toBeNull();
  });

  it("keep the pages loaded after a decision", async () => {
    serve({
      [FIRST]: listed([BOYFRIEND], { hasMore: true }),
      "?page=1&showKnown=false&showUnsafe=false": listed([BUTTONS])
    });
    open();
    await rowOf("Distracted Boyfriend");
    fireEvent.click(more());
    const row = await rowOf("Two Buttons");
    global.fetch.mockClear();

    fireEvent.click(button(row, "Dismiss"));

    await waitFor(() =>
      expect(asked()).toEqual([
        FIRST,
        "?page=1&showKnown=false&showUnsafe=false"
      ])
    );
    expect(await screen.findByText("Two Buttons")).toBeInTheDocument();
  });

  it("hold Load more until the switched list has arrived", async () => {
    const server = serve({ [FIRST]: listed([BUTTONS], { hasMore: true }) });
    open();
    await rowOf("Two Buttons");
    let answer;
    server.lists[ALL] = () => new Promise((resolve) => (answer = resolve));

    fireEvent.click(toggle());

    await waitFor(() => expect(more()).toHaveAttribute("aria-busy", "true"));
    await act(async () => answer(json(listed([BOYFRIEND], { hasMore: true }))));
    expect(more()).toHaveAttribute("aria-busy", "false");
  });

  it("offer Retry after a first load that failed", async () => {
    const server = serve({ [FIRST]: () => failure("Server Error", 500) });
    open();
    const retry = await screen.findByRole("button", { name: "Retry" });
    server.lists[FIRST] = listed([BUTTONS]);

    fireEvent.click(retry);

    expect(await screen.findByText("Two Buttons")).toBeInTheDocument();
  });

  it.each([
    [
      "that nothing is new, and that known names are hidden",
      listed(),
      "No new trending names right now.",
      true
    ],
    [
      "that the intake is off",
      listed([], { enabled: false }),
      "Trend intake is switched off.",
      false
    ]
  ])("say %s", async (_name, reply, words, switchable) => {
    serve({ [FIRST]: reply });
    open();

    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox").length > 0).toBe(switchable);
  });

  it("stay listed when the intake was switched off after they arrived", async () => {
    serve({ [FIRST]: listed([BUTTONS], { enabled: false }) });
    open();

    await rowOf("Two Buttons");

    expect(screen.queryByText("Trend intake is switched off.")).toBeNull();
  });

  it("are shown as not loaded, not as none, after a failure", async () => {
    serve({ [FIRST]: () => failure("Server Error", 500) });
    open();

    await screen.findByText("The trending names could not be loaded.");

    expect(toast()).toBe("Server Error");
    expect(screen.queryByText("No new trending names right now.")).toBeNull();
  });
});

describe("a trending name's row", () => {
  it.each([
    ["Dismiss", "t3/dismiss"],
    ["Mark used", "t3/used"]
  ])("%s changes that one row, once, and lists again", async (name, route) => {
    const server = serve({ [FIRST]: listed([BUTTONS]) });
    open();
    const row = await rowOf("Two Buttons");
    let answer;
    server.onPost = () => new Promise((resolve) => (answer = resolve));

    fireEvent.click(button(row, name));
    fireEvent.click(button(row, name));
    expect(button(row, name)).toHaveAttribute("aria-busy", "true");
    const other = name === "Dismiss" ? "Mark used" : "Dismiss";
    expect(button(row, other)).toBeDisabled();
    server.lists[FIRST] = listed();
    await act(async () => answer(json({ message: "Done." })));

    await screen.findByText("No new trending names right now.");
    expect(posted()).toEqual([route]);
  });

  it.each([
    [409, "That suggestion was already decided."],
    [404, "Suggestion not found."]
  ])("shows a %i and lists again", async (status, said) => {
    const server = serve({ [FIRST]: listed([BUTTONS]) });
    open();
    const row = await rowOf("Two Buttons");
    server.onPost = () => failure(said, status);
    server.lists[FIRST] = listed();

    fireEvent.click(button(row, "Dismiss"));

    await screen.findByText("No new trending names right now.");
    expect(toast()).toBe(said);
  });

  it("stays after any other failure", async () => {
    const server = serve({ [FIRST]: listed([BUTTONS]) });
    open();
    const row = await rowOf("Two Buttons");
    server.onPost = () => failure("Server Error", 500);

    fireEvent.click(button(row, "Mark used"));

    await waitFor(() => expect(toast()).toBe("Server Error"));
    expect(asked()).toEqual([FIRST]);
    expect(screen.getByText("Two Buttons")).toBeInTheDocument();
  });

  it.each([
    ["Distracted Boyfriend", "Distracted%20Boyfriend"],
    [
      "Tom & Jerry #1 / こんにちは",
      "Tom%20%26%20Jerry%20%231%20%2F%20%E3%81%93%E3%82%93%E3%81%AB%E3%81%A1%E3%81%AF"
    ]
  ])("looks %s up in a new tab", async (name, encoded) => {
    serve({ [FIRST]: listed([trend(1, name)]) });
    open();
    const row = await rowOf(name);

    const links = [
      ["Know Your Meme", `https://knowyourmeme.com/search?q=${encoded}`],
      ["Reddit", `https://www.reddit.com/search/?q=${encoded}`]
    ];
    for (const [label, address] of links) {
      const link = row.getByRole("link", { name: label });
      expect(link).toHaveAttribute("href", address);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it.each([
    ["Distracted Boyfriend", "Distracted%20Boyfriend"],
    ["Me & You #1+1", "Me%20%26%20You%20%231%2B1"]
  ])("opens the question form with %s as the answer", async (name, encoded) => {
    serve({ [FIRST]: listed([trend(1, name)]) });
    open();
    const row = await rowOf(name);

    fireEvent.click(button(row, "Write question"));

    expect(screen.getByRole("status")).toHaveTextContent(
      `/question-request/knowledge?answer=${encoded}`
    );
    const answer = screen.getByLabelText("Answer:");
    expect(answer).toHaveValue(name);
    fireEvent.change(answer, { target: { value: "Edited" } });
    expect(answer).toHaveValue("Edited");
  });
});

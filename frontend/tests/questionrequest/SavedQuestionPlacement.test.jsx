import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act, waitFor } from "@testing-library/react";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import {
  json,
  openQueue,
  queueOf,
  renderWithProviders,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";

// A question waiting for a decision is stored as not approved.
const classic = { ...waitingClassic, approved: false };
const otherClassic = { ...classic, _id: "3", question: "What is 5 + 5?" };
const knowledge = {
  _id: "7",
  question: "https://img.example/earth.jpg",
  correctOption: "Earth",
  difficulty: 2,
  createdBy: "user2",
  type: "knowledge"
};

const panel = () => document.querySelector(".question-details-request");
const panelFields = (selector) => panel().querySelectorAll(selector);
const searchResults = () => document.querySelector(".search-results-list");
const gridText = () =>
  document.querySelector(".unapproved-questions-grid").textContent;
const gridCell = (text) =>
  [...document.querySelectorAll('.ag-cell[col-id="question"]')].find(
    (cell) => cell.textContent === text
  );

// The dashboard switched from the classic waiting queue to the knowledge one.
const openKnowledgeQueue = async (waiting) => {
  global.fetch = vi
    .fn()
    .mockResolvedValueOnce(queueOf([], []))
    .mockResolvedValueOnce(queueOf([waiting], []))
    .mockResolvedValue(json({}));
  renderWithProviders();
  // The second "Knowledge" button is the waiting queue's.
  fireEvent.click(screen.getAllByText("Knowledge")[1]);
  await screen.findByText(waiting.question);
};

const openEditor = async () => {
  fireEvent.click(await screen.findByText(/Edit/));
  await screen.findByText("Save");
};

const save = () => fireEvent.click(screen.getByText("Save"));

// Types a new answer in the open knowledge editor and saves once the picture has been checked.
const saveAnswer = async (answer) => {
  await openEditor();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  fireEvent.change(panelFields("input[type=text]")[0], {
    target: { value: "https://img.example/mars.jpg" }
  });
  fireEvent.change(panelFields("input[type=text]")[1], {
    target: { value: answer }
  });
  await act(() => vi.advanceTimersByTimeAsync(1000));
  save();
  await act(() => vi.advanceTimersByTimeAsync(0));
  vi.useRealTimers();
};

beforeEach(() => {
  signInAdmin();
  store.dispatch(clearError());
  vi.stubGlobal(
    "Image",
    class {
      set src(_address) {
        this.onload?.();
      }
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a saved edit of a question found by search", () => {
  // Search lists playable questions: approved ones, and older ones stored without the mark.
  it.each([
    ["an approved question", { approved: true }],
    ["a question stored without an approval mark", {}]
  ])("is shown for %s", async (_, mark) => {
    await openQueue([classic], json([{ ...knowledge, ...mark }]));
    global.fetch.mockResolvedValue(json({}));
    // The first "Knowledge" button is the search's own.
    fireEvent.click(screen.getAllByText("Knowledge")[0]);
    fireEvent.change(screen.getByPlaceholderText(/Search by Questions/), {
      target: { value: "Ear" }
    });
    fireEvent.click(await screen.findByText("Earth"));

    await saveAnswer("Mars");

    expect(searchResults()).toHaveTextContent("Mars");
    expect(panel()).toHaveTextContent("Mars");
    expect(store.getState().error.errorMessage).toMatch(/saved/i);
    expect(store.getState().error.success).toBe(true);
    // A knowledge question has no category: the waiting grid's choices stay as they were.
    const choices = document.querySelector("select.category-select").options;
    expect([...choices].map((option) => option.text)).toEqual([
      "Select Category",
      "General",
      "Other"
    ]);
  });
});

describe("a saved edit of a waiting question", () => {
  it("changes its own row and no other", async () => {
    await openQueue([classic, otherClassic], json({}));
    fireEvent.click(gridCell(classic.question));
    await openEditor();
    fireEvent.change(panelFields("textarea")[0], {
      target: { value: "What is 3 + 3?" }
    });

    save();
    await act(async () => {});

    expect(gridText()).toContain("What is 3 + 3?");
    expect(gridText()).toContain(otherClassic.question);
    expect(gridText()).not.toContain(classic.question);
  });

  it("shows the new answer of a knowledge question in its row", async () => {
    await openKnowledgeQueue({ ...knowledge, approved: false });
    fireEvent.click(gridCell(knowledge.question));

    await saveAnswer("Mars");

    expect(gridText()).toContain("Mars");
    expect(gridText()).not.toContain("Earth");
  });

  it("does not reopen a panel that was closed while it was being saved", async () => {
    let answer;
    await openQueue(
      [classic],
      new Promise((resolve) => {
        answer = () => resolve(json({}));
      })
    );
    fireEvent.click(gridCell(classic.question));
    await openEditor();
    save();
    // The row toggles its panel.
    fireEvent.click(gridCell(classic.question));
    // The grid reports a click a moment after it happens.
    await waitFor(() => expect(panel()).not.toBeInTheDocument());

    await act(async () => answer());

    expect(store.getState().error.success).toBe(true);
    expect(panel()).not.toBeInTheDocument();
  });
});

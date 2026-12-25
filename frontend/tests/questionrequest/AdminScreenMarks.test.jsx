import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import {
  callsTo,
  json,
  openQueue,
  queueOf,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";
import { stubPhone } from "../utils/phone";
import { makeSaveEdit } from "../../src/components/questionrequest/admin/makeSaveEdit";

const waiting = { ...waitingClassic, approved: false };
const marked = (_id, question, verdict) => ({
  ...waiting,
  _id,
  question,
  screen: { verdict, quality: 3, at: "2026-01-01T00:00:00.000Z" }
});
const held = marked("h", "Held one?", "hold");
const rejected = marked("r", "Rejected one?", "reject");
const passed = marked("o", "Passed one?", "ok");

const SLOW = { timeout: 5000 };
const rowOf = (question) =>
  within(screen.getByText(question.question).closest('[role="row"]'));
const toggle = () =>
  screen.getByRole("button", { name: "Show rejected by screen" });
const showRejected = async (...questions) => {
  global.fetch.mockResolvedValueOnce(queueOf(questions));
  fireEvent.click(toggle());
  await screen.findByText(questions[0].question, undefined, SLOW);
};

beforeEach(signInAdmin);
afterEach(() => vi.unstubAllGlobals());

describe("what the AI screen said, in the review queue", () => {
  it("marks a held question with a word, and leaves the others bare", async () => {
    await openQueue([held, passed, { ...waiting, question: "Unscreened?" }]);

    expect(screen.getByText("AI screen")).toBeInTheDocument();
    expect(rowOf(held).getByText("Held")).toBeInTheDocument();
    expect(screen.getAllByText("Held")).toHaveLength(1);
    expect(screen.queryByText("Rejected")).not.toBeInTheDocument();
  });

  it("says so on a held question the screen never read", async () => {
    const skipped = {
      ...waiting,
      _id: "s",
      question: "Skipped one?",
      screen: {
        verdict: "hold",
        reason: "rate",
        at: "2026-01-01T00:00:00.000Z"
      }
    };

    await openQueue([skipped, held]);

    expect(
      rowOf(skipped).getByText("Held (screen did not run)")
    ).toBeInTheDocument();
    expect(rowOf(held).getByText("Held")).toBeInTheDocument();
  });

  it("asks for the rejected ones only once the toggle is on", async () => {
    await openQueue([held]);

    expect(toggle()).toHaveAttribute("aria-pressed", "false");
    expect(toggle()).toHaveTextContent("Show rejected by screen");
    expect(callsTo("/fetch-classic")[0][0]).not.toContain("screened");

    await showRejected(held, rejected);

    expect(toggle()).toHaveAttribute("aria-pressed", "true");
    expect(callsTo("/fetch-classic")[1][0]).toMatch(/\?reported=1&screened=1$/);
    expect(rowOf(rejected).getByText("Rejected")).toBeInTheDocument();
  });

  it("shows no mark on a question an admin has approved", async () => {
    const live = { ...rejected, approved: true, reportCount: 3 };

    await openQueue([live, held]);

    expect(screen.getByText(live.question)).toBeInTheDocument();
    expect(screen.queryByText("Rejected")).not.toBeInTheDocument();
  });

  it("puts the mark under the question on a phone", async () => {
    stubPhone();

    await openQueue([held]);

    expect(screen.queryByText("AI screen")).not.toBeInTheDocument();
    expect(
      screen.getByText("Held").closest(".grid-cell-question")
    ).not.toBeNull();
  });
});

describe("the mark after an edit", () => {
  // The queue's row after the moderator saves `change` to the held question.
  const rowAfter = async (change) => {
    let rows = [held];
    global.fetch = vi.fn().mockResolvedValue(json({}));
    const ignore = () => {};
    const save = makeSaveEdit({
      queue: {
        runOn: (_id, action) => action(),
        setClassicQuestions: (update) => (rows = update(rows)),
        setCategories: ignore
      },
      search: { replace: ignore },
      panel: {
        setSelectedQuestion: ignore,
        setEditModeQuestionId: ignore
      },
      inputs: {
        setEditedDifficulties: ignore,
        setSelectedCategories: ignore
      },
      toast: ignore
    });
    await save({ ...held, ...change }, held.category);
    return rows[0];
  };

  it.each([
    ["question", { question: "New words?" }],
    ["options", { options: ["5", "6", "7", "8"] }],
    ["explanation", { explanation: "New reason." }]
  ])("goes when the %s it read is changed", async (_what, change) => {
    expect((await rowAfter(change)).screen).toBeUndefined();
  });

  it("stays when the words stay", async () => {
    expect((await rowAfter({ difficulty: 2 })).screen).toEqual(held.screen);
  });
});

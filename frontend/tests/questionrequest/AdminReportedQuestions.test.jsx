import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen, fireEvent, act, within } from "@testing-library/react";
import {
  callsTo,
  json,
  openQueue,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";
import { stubPhone } from "../utils/phone";

const waiting = { ...waitingClassic, approved: false };
const live = {
  ...waiting,
  _id: "9",
  question: "What is 5 + 5?",
  approved: true,
  reportCount: 3,
  reportReasons: [
    { reason: "Wrong answer", count: 2 },
    { reason: "Unclear", count: 1 }
  ]
};
const reportedWaiting = {
  ...waiting,
  reportCount: 1,
  reportReasons: [{ reason: "Not suitable", count: 1 }]
};

const rowOf = (question) =>
  within(screen.getByText(question.question).closest('[role="row"]'));
const actionsOf = (question) =>
  rowOf(question)
    .getAllByRole("button")
    .map((button) => button.textContent);
const click = async (target) => {
  fireEvent.click(target);
  await act(async () => {});
};

const openReported = async (...questions) => {
  await openQueue(questions);
  global.fetch.mockResolvedValue(json({}));
};

beforeEach(signInAdmin);

describe("reported questions in the review queue", () => {
  it("asks the server for them", async () => {
    await openReported(live);

    expect(callsTo("/fetch-classic")[0][0]).toMatch(
      /\/api\/questions\/fetch-classic\?reported=1$/
    );
  });

  it("shows each one's report count and reasons", async () => {
    await openReported(live, waiting);

    expect(
      rowOf(live).getByText("Wrong answer 2, Unclear 1")
    ).toBeInTheDocument();
    expect(rowOf(live).getByText("3")).toBeInTheDocument();
    expect(rowOf(waiting).queryByText(/Unclear/)).not.toBeInTheDocument();
  });

  it("offers Keep and Delete for a question already in play", async () => {
    await openReported(live);

    expect(actionsOf(live)).toEqual(["Keep", "Delete"]);
  });

  // The server leaves `approved` unset on the questions the game shipped with.
  it("treats a reported question with no approval mark as in play", async () => {
    const { approved: _mark, ...unmarked } = live;
    await openReported(unmarked, waiting);

    expect(actionsOf(unmarked)).toEqual(["Keep", "Delete"]);
    await click(rowOf(unmarked).getByText("Keep"));

    expect(screen.queryByText(unmarked.question)).not.toBeInTheDocument();
  });

  it("offers Keep beside Approve and Reject for a waiting one", async () => {
    await openReported(reportedWaiting);

    expect(actionsOf(reportedWaiting)).toEqual(["Approve", "Reject", "Keep"]);
  });

  it("takes a kept question in play out of the queue", async () => {
    await openReported(live, waiting);

    await click(rowOf(live).getByText("Keep"));

    const [url, init] = callsTo("/keep-")[0];
    expect(url).toMatch(/\/api\/question-reports\/keep-classic\/9$/);
    expect(init.method).toBe("PUT");
    expect(screen.queryByText(live.question)).not.toBeInTheDocument();
    expect(screen.getByText(waiting.question)).toBeInTheDocument();
  });

  it("keeps a kept waiting question in the queue without its reports", async () => {
    await openReported(reportedWaiting);

    await click(rowOf(reportedWaiting).getByText("Keep"));

    expect(actionsOf(reportedWaiting)).toEqual(["Approve", "Reject"]);
    expect(screen.queryByText("Not suitable 1")).not.toBeInTheDocument();
  });

  it("shows the saved text of an edited question in play, still reported", async () => {
    await openReported(live);

    await click(screen.getByText(live.question));
    await click(await screen.findByText(/Edit/));
    fireEvent.change(screen.getByDisplayValue(live.question), {
      target: { value: "What is 6 + 6?" }
    });
    await click(screen.getByText("Save"));

    const edited = { question: "What is 6 + 6?" };
    expect(rowOf(edited).getByText("3")).toBeInTheDocument();
    expect(actionsOf(edited)).toEqual(["Keep", "Delete"]);
  });

  // A search result carries the report count without the reasons.
  it("keeps the reasons when the question is edited from the search results", async () => {
    const { reportReasons: _reasons, ...found } = live;
    await openReported(live);
    global.fetch.mockResolvedValueOnce(json([found]));
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText(/Search by Questions/), {
        target: { value: "5" }
      });
    });

    await click(document.querySelector(".search-result-item"));
    await click(await screen.findByText(/Edit/));
    fireEvent.change(screen.getByDisplayValue(live.question), {
      target: { value: "What is 6 + 6?" }
    });
    await click(screen.getByText("Save"));

    // Only the queue shows reasons; the search list shows the question's text alone.
    expect(screen.getByText("Wrong answer 2, Unclear 1")).toBeInTheDocument();
  });

  it("takes a deleted question in play out of the queue", async () => {
    await openReported(live, waiting);

    await click(rowOf(live).getByText("Delete"));
    await click(screen.getByTestId("delete-button"));

    expect(callsTo("/delete-classic/9")).toHaveLength(1);
    expect(screen.queryByText(live.question)).not.toBeInTheDocument();
  });
});

describe("reported questions on a phone", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [
      reportedWaiting,
      "Reported 1 time: Not suitable 1",
      ["Approve", "Reject", "Keep"]
    ],
    [live, "Reported 3 times: Wrong answer 2, Unclear 1", ["Keep", "Delete"]]
  ])(
    "says under the question how often and why ($question)",
    async (question, label, actions) => {
      stubPhone();
      await openReported(question);

      expect(rowOf(question).getByText(label)).toBeInTheDocument();
      expect(actionsOf(question)).toEqual(actions);
    }
  );
});

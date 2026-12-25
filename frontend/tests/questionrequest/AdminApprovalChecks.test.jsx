import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent, act, within } from "@testing-library/react";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import {
  callsTo,
  json,
  openQueue,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";

const first = { ...waitingClassic, approved: false };
const second = {
  ...first,
  _id: "9",
  question: "What is 5 + 5?",
  difficulty: 3
};

const toast = () => store.getState().error;
const rowOf = (question) =>
  within(screen.getByText(question.question).closest('[role="row"]'));
const approve = async (question) => {
  fireEvent.click(rowOf(question).getByText("Approve"));
  await act(async () => {});
};
const sent = () =>
  callsTo("/approve-").map(([url, init]) => [
    url.split("/api/questions/")[1],
    JSON.parse(init.body)
  ]);

const openWaiting = async (...questions) => {
  await openQueue(questions);
  global.fetch.mockResolvedValue(json({}));
};

beforeEach(() => {
  signInAdmin();
  store.dispatch(clearError());
});

describe("approving one of several waiting questions", () => {
  it("sends that question's own difficulty and reports success", async () => {
    await openWaiting(first, second);

    await approve(second);

    expect(sent()).toEqual([
      ["approve-classic/9", { category: "General", difficulty: 3, __v: 0 }]
    ]);
    expect(toast()).toMatchObject({
      errorMessage: "Question approved successfully!",
      success: true
    });
  });

  it("still takes a typed category after another question was approved", async () => {
    await openWaiting(first, { ...second, category: "Community" });
    await approve(first);

    fireEvent.change(rowOf(second).getByRole("combobox"), {
      target: { value: "Other" }
    });
    await approve(second);
    fireEvent.change(screen.getByPlaceholderText("Type category name..."), {
      target: { value: "Space" }
    });
    fireEvent.click(screen.getByTestId("approve-button"));
    await act(async () => {});

    expect(sent()[1]).toEqual([
      "approve-classic/9",
      { category: "Space", difficulty: 3, __v: 0 }
    ]);
  });
});

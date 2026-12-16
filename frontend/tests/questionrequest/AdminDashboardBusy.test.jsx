import { describe, it, expect, beforeEach } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";
import {
  callsTo,
  failure,
  json,
  openQueue,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";

const question = (id, text) => ({
  ...waitingClassic,
  _id: id,
  question: text
});
const first = question("2", "What is 2 + 2?");
const second = question("3", "What is 3 + 3?");

// A reply the test lets through when it chooses.
const held = () => {
  let release;
  const reply = new Promise((resolve) => {
    release = resolve;
  });
  return { reply, release: () => act(async () => release(json({}))) };
};

beforeEach(signInAdmin);

describe("one moderator action at a time on a question", () => {
  it("does not open the rejection of a question while its approval is running", async () => {
    const approval = held();
    await openQueue([first], approval.reply);
    fireEvent.click(screen.getByText("Approve"));

    fireEvent.click(screen.getByText("Reject"));

    expect(screen.queryByTestId("reject-button")).not.toBeInTheDocument();
    await approval.release();
    expect(callsTo("/reject-")).toHaveLength(0);
  });

  it("does not approve a question while its rejection is running", async () => {
    const rejection = held();
    await openQueue([first], rejection.reply);
    fireEvent.click(screen.getByText("Reject"));
    fireEvent.click(await screen.findByTestId("reject-button"));
    await act(async () => {});
    expect(callsTo("/reject-")).toHaveLength(1);

    fireEvent.click(screen.getByText("Approve"));

    expect(callsTo("/approve-")).toHaveLength(0);
    await rejection.release();
  });

  it("keeps the other waiting questions usable while one is being approved", async () => {
    const approval = held();
    await openQueue([first, second], approval.reply);
    fireEvent.click(screen.getAllByText("Approve")[0]);

    fireEvent.click(screen.getAllByText("Reject")[1]);

    expect(await screen.findByTestId("reject-button")).toBeInTheDocument();
    await approval.release();
  });

  it("frees the question again when the action fails", async () => {
    await openQueue([first], failure("Server error"));
    fireEvent.click(screen.getByText("Approve"));
    await act(async () => {});

    fireEvent.click(screen.getByText("Reject"));

    expect(await screen.findByTestId("reject-button")).toBeInTheDocument();
  });

  it("sends one approval when Approve is clicked twice before the screen redraws", async () => {
    const approval = held();
    await openQueue([first], approval.reply);
    const approve = screen.getByText("Approve");

    // One batch: the busy state is not drawn between the two clicks, so only the guard stops the second.
    act(() => {
      fireEvent.click(approve);
      fireEvent.click(approve);
    });

    expect(callsTo("/approve-")).toHaveLength(1);
    await approval.release();
  });

  it("sends one deletion when Delete is confirmed twice before the screen redraws", async () => {
    const deletion = held();
    await openQueue([first], deletion.reply);
    fireEvent.click(screen.getByText(first.question));
    fireEvent.click(await screen.findByText(/Delete/));
    const confirm = await screen.findByTestId("delete-button");

    act(() => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });

    expect(callsTo("/delete-")).toHaveLength(1);
    await deletion.release();
  });

  it("keeps the reason popup open, with the reason, when the question is busy", async () => {
    const approval = held();
    await openQueue([first], approval.reply);
    fireEvent.click(screen.getByText("Reject"));
    fireEvent.change(await screen.findByPlaceholderText(/Optional/), {
      target: { value: "wrong answer key" }
    });
    // The question gets busy after the popup opened.
    fireEvent.click(screen.getByText("Approve"));

    fireEvent.click(screen.getByTestId("reject-button"));

    expect(screen.getByTestId("reject-button")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Optional/)).toHaveValue(
      "wrong answer key"
    );
    expect(callsTo("/reject-")).toHaveLength(0);
    await approval.release();
  });
});

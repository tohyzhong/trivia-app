import "@testing-library/jest-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import {
  callsTo,
  json,
  openQueue,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";

const CHANGED =
  "This question was changed since you opened it. Reload it and try again.";
const waiting = { ...waitingClassic, approved: false };
// What another admin, or an Apply, left in the meantime.
const current = { ...waiting, difficulty: 5, __v: 3 };

const stale = () => ({
  ok: false,
  status: 409,
  json: async () => ({ message: CHANGED, question: current })
});

const panel = () =>
  within(screen.getByRole("region", { name: "Question Details" }));
const explanation = (text) => panel().getByDisplayValue(text);
const sent = () =>
  callsTo("/update-classic/").map(([, { body }]) => JSON.parse(body));

const open = async (...replies) => {
  await openQueue([waiting], ...replies);
  fireEvent.click(screen.getByText(waiting.question));
  fireEvent.click(await screen.findByRole("button", { name: /Edit$/ }));
};
const typeAndSave = async (from, to) => {
  fireEvent.change(explanation(from), { target: { value: to } });
  const save = panel().getByRole("button", { name: "Save" });
  save.focus();
  fireEvent.click(save);
  await act(async () => {});
};
const CLOSE = "Close to copy my text";
const toast = () => store.getState().error.errorMessage;

beforeEach(() => {
  signInAdmin();
  store.dispatch(clearError());
});

describe("saving a question that was changed meanwhile", () => {
  it("sends the stamp of the copy the editor opened, 0 for none", async () => {
    await open(json({}));

    await typeAndSave(waiting.explanation, "Reworded.");

    expect(sent()[0].__v).toBe(0);
  });

  it("sends the next stamp on a second save", async () => {
    await open(json({}), json({}));
    await typeAndSave(waiting.explanation, "Reworded.");
    fireEvent.click(await screen.findByRole("button", { name: /Edit$/ }));

    await typeAndSave("Reworded.", "Again.");

    expect(sent().map((body) => body.__v)).toEqual([0, 1]);
  });

  it("says so once, in a modal dialog over what was typed", async () => {
    const shown = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    await open(stale());

    await typeAndSave(waiting.explanation, "My own words.");

    const dialog = screen.getByRole("dialog", {
      name: "This question was changed"
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(shown).toHaveBeenCalled();
    expect(dialog).toHaveTextContent("Nothing was saved.");
    expect(toast()).toBeFalsy();
    expect(explanation("My own words.")).toBeInTheDocument();
    shown.mockRestore();
  });

  it.each([
    [
      "Escape",
      () =>
        fireEvent(
          screen.getByRole("dialog"),
          new Event("cancel", { cancelable: true })
        )
    ],
    ["its button", () => fireEvent.click(screen.getByText(CLOSE))]
  ])("closes on %s and gives the focus back to Save", async (_name, close) => {
    await open(stale());
    await typeAndSave(waiting.explanation, "My own words.");

    close();

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(panel().getByRole("button", { name: "Save" })).toHaveFocus();
    expect(explanation("My own words.")).toBeInTheDocument();
  });

  it("keeps the typed text after closing, and refuses the next save too", async () => {
    await open(stale(), stale());
    await typeAndSave(waiting.explanation, "My own words.");

    fireEvent.click(screen.getByRole("button", { name: CLOSE }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(explanation("My own words.")).toBeInTheDocument();
    fireEvent.click(panel().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toHaveLength(2));
    // Still the stamp of the copy the editor opened: nothing is overwritten.
    expect(sent()[1].__v).toBe(0);
  });

  it("shows the stored version on Reload, and saves from it", async () => {
    await open(stale(), json({}));
    await typeAndSave(waiting.explanation, "My own words.");

    fireEvent.click(screen.getByRole("button", { name: "Reload question" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByDisplayValue("My own words.")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Question Details" })
    ).toHaveFocus();
    fireEvent.click(panel().getByRole("button", { name: /Edit$/ }));
    expect(panel().getAllByRole("spinbutton")[0]).toHaveValue(5);
    await typeAndSave(current.explanation, "Reworded.");
    expect(sent()[1]).toMatchObject({ difficulty: 5, __v: 3 });
  });
});

describe("approving a question that was changed meanwhile", () => {
  const approvals = () =>
    callsTo("/approve-classic/").map(([, { body }]) => JSON.parse(body));
  const approve = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await act(async () => {});
  };

  it("sends the row's stamp, shows the dialog, then approves from the stored copy", async () => {
    await openQueue([waiting], stale(), json({}));

    await approve();

    expect(screen.getByRole("dialog")).toHaveTextContent("Nothing was saved.");
    expect(toast()).toBeFalsy();
    // No editor holds text for it, so there is nothing to discard or copy.
    expect(screen.queryByText("Reload question")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await approve();
    expect(approvals()).toMatchObject([
      { __v: 0, difficulty: waiting.difficulty },
      { __v: 3, difficulty: 5 }
    ]);
  });
});

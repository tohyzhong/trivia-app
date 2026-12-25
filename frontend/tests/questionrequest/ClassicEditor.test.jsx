import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import {
  callsTo,
  json,
  queueOf,
  renderWithProviders,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";

const question = { ...waitingClassic, approved: false };

const toast = () => store.getState().error.errorMessage;

const open = async (waiting = question) => {
  global.fetch = vi
    .fn()
    .mockResolvedValueOnce(queueOf([waiting], ["General", "Meme God"]))
    .mockResolvedValue(json({}));
  renderWithProviders();
  await screen.findByText(waiting.question);
};

const gridCategory = () => document.querySelector("select.category-select");
const panelCategory = () =>
  document.querySelector(".question-details-request select");

const openEditor = async () => {
  fireEvent.click(screen.getByText(question.question));
  fireEvent.click(await screen.findByText(/Edit/));
  await screen.findByText("Save");
};

beforeEach(() => {
  signInAdmin();
  store.dispatch(clearError());
});

describe("the classic question editor", () => {
  it("starts on the category the question is listed under", async () => {
    await open();
    await openEditor();

    expect(panelCategory()).toHaveValue("General");
  });

  it("leaves the grid's category alone when the edit is cancelled", async () => {
    await open();
    await openEditor();

    fireEvent.change(panelCategory(), { target: { value: "Meme God" } });
    fireEvent.click(screen.getByText("Cancel"));

    expect(gridCategory()).toHaveValue("General");
    expect(callsTo("/update-")).toHaveLength(0);
  });

  it("opens a closed panel on the read-only view, not back in the edit form", async () => {
    await open();
    await openEditor();

    // The grid row toggles the panel: close it, then open it again.
    const cell = () => document.querySelector('.ag-cell[col-id="question"]');
    fireEvent.click(cell());
    fireEvent.click(cell());

    expect(await screen.findByText(/Edit/)).toBeInTheDocument();
    expect(screen.queryByText("Save")).not.toBeInTheDocument();
  });

  it("starts again from the saved question after a cancelled edit", async () => {
    await open();
    await openEditor();
    fireEvent.change(
      document.querySelector(".question-details-request textarea"),
      { target: { value: "changed, then cancelled" } }
    );
    fireEvent.click(screen.getByText("Cancel"));

    fireEvent.click(await screen.findByText(/Edit/));

    expect(
      document.querySelector(".question-details-request textarea")
    ).toHaveValue("What is 2 + 2?");
  });

  it("shows the saved category in the grid, over a pick made there earlier", async () => {
    await open();
    fireEvent.change(gridCategory(), { target: { value: "Meme God" } });
    await openEditor();
    expect(panelCategory()).toHaveValue("General");

    fireEvent.click(screen.getByText("Save"));
    await act(async () => {});

    expect(JSON.parse(callsTo("/update-classic/2")[0][1].body).category).toBe(
      "General"
    );
    expect(gridCategory()).toHaveValue("General");
  });

  it("saves a category typed under Other", async () => {
    await open();
    await openEditor();
    fireEvent.change(panelCategory(), { target: { value: "Other" } });
    fireEvent.change(screen.getByPlaceholderText("Please Enter a Category"), {
      target: { value: "  Space  " }
    });

    fireEvent.click(screen.getByText("Save"));
    await act(async () => {});

    expect(JSON.parse(callsTo("/update-classic/2")[0][1].body).category).toBe(
      "Space"
    );
  });

  it("lists a category typed under Other, so the grid can approve into it", async () => {
    await open();
    await openEditor();
    fireEvent.change(panelCategory(), { target: { value: "Other" } });
    fireEvent.change(screen.getByPlaceholderText("Please Enter a Category"), {
      target: { value: "Space" }
    });
    fireEvent.click(screen.getByText("Save"));
    await act(async () => {});
    expect(gridCategory()).toHaveValue("Space");

    fireEvent.click(screen.getByText("Approve"));
    await act(async () => {});

    expect(toast()).not.toBe("Please select a category.");
    expect(JSON.parse(callsTo("/approve-classic/2")[0][1].body).category).toBe(
      "Space"
    );
  });

  it("saves every field that was edited", async () => {
    await open();
    await openEditor();
    const [questionBox, explanationBox] = document.querySelectorAll(
      ".question-details-request textarea"
    );
    const optionBoxes = document.querySelectorAll(
      ".question-details-request input[type=text]"
    );
    const [difficultyBox, correctBox] = document.querySelectorAll(
      ".question-details-request input[type=number]"
    );
    fireEvent.change(questionBox, { target: { value: "What is 3 + 3?" } });
    ["five", "six", "seven", "eight"].forEach((text, index) =>
      fireEvent.change(optionBoxes[index], { target: { value: text } })
    );
    fireEvent.change(correctBox, { target: { value: "2" } });
    fireEvent.change(difficultyBox, { target: { value: "3" } });
    fireEvent.change(explanationBox, { target: { value: "3 + 3 = 6" } });

    fireEvent.click(screen.getByText("Save"));
    await act(async () => {});

    expect(JSON.parse(callsTo("/update-classic/2")[0][1].body)).toEqual({
      ...question,
      question: "What is 3 + 3?",
      options: ["five", "six", "seven", "eight"],
      correctOption: 2,
      difficulty: 3,
      explanation: "3 + 3 = 6",
      category: "General",
      // The stamp of the copy the editor opened.
      __v: 0
    });
  });

  it("refuses to save without a category", async () => {
    await open();
    await openEditor();
    fireEvent.change(panelCategory(), { target: { value: "" } });

    fireEvent.click(screen.getByText("Save"));

    expect(callsTo("/update-")).toHaveLength(0);
    expect(toast()).toBe("Please select a category.");
  });
});

describe("approving from the grid", () => {
  it("refuses a question that is not complete, with the reason", async () => {
    await open({ ...question, options: ["1", "", "3", "4"] });

    fireEvent.click(screen.getByText("Approve"));

    expect(callsTo("/approve-")).toHaveLength(0);
    expect(toast()).toBe(
      "Every option needs text. Open the question and use Edit."
    );
  });

  it("approves a complete question", async () => {
    await open();

    fireEvent.click(screen.getByText("Approve"));
    await act(async () => {});

    expect(JSON.parse(callsTo("/approve-classic/2")[0][1].body)).toEqual({
      category: "General",
      difficulty: 1,
      __v: 0
    });
  });
});

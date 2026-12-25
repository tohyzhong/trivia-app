import "@testing-library/jest-dom";
import { describe, expect, it, beforeEach } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders, signInAdmin } from "./adminDashboardHarness";
import {
  openSignals,
  page,
  relabel,
  rowOf,
  serve,
  wrongKey
} from "./signalsHarness";

const tab = (name) => screen.getByRole("tab", { name });
const press = (key, held) =>
  fireEvent.keyDown(document.activeElement, { key, ...held });
const details = () => screen.getByRole("region", { name: "Question Details" });
const panel = () => within(details());

beforeEach(signInAdmin);

describe("the dashboard's tabs", () => {
  it("start on Questions, with today's content as its panel", () => {
    serve();
    renderWithProviders();

    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Questions",
      "Play signals",
      "Trending"
    ]);
    expect(tab("Questions")).toHaveAttribute("aria-selected", "true");
    expect(tab("Play signals")).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Questions");
    expect(screen.getByRole("tabpanel")).toHaveTextContent(
      "Unapproved Community Questions"
    );
  });

  it.each([
    ["ArrowRight", "Questions", "Play signals"],
    ["ArrowRight", "Play signals", "Trending"],
    ["ArrowRight", "Trending", "Questions"],
    ["ArrowLeft", "Questions", "Trending"],
    ["ArrowLeft", "Play signals", "Questions"],
    ["End", "Questions", "Trending"],
    ["Home", "Play signals", "Questions"]
  ])("%s on %s focuses %s without selecting it", (key, from, to) => {
    serve();
    renderWithProviders();
    fireEvent.click(tab(from));
    tab(from).focus();

    press(key);

    expect(tab(to)).toHaveFocus();
    expect(tab(from)).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName(from);

    // Enter and Space press a focused button.
    fireEvent.click(tab(to));

    expect(tab(to)).toHaveAttribute("aria-selected", "true");
    expect(tab(to)).toHaveAttribute("tabindex", "0");
    expect(tab(from)).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName(to);
  });

  it.each(["altKey", "ctrlKey", "metaKey", "shiftKey"])(
    "leave a key pressed with %s to the browser",
    (modifier) => {
      serve();
      renderWithProviders();
      tab("Questions").focus();

      const kept = press("ArrowRight", { [modifier]: true });

      expect(kept).toBe(true);
      expect(tab("Questions")).toHaveFocus();
    }
  );
});

describe("Edit question on a signal", () => {
  const edit = async () => {
    const row = await rowOf(
      "Possible wrong answer key",
      wrongKey.question.question
    );
    fireEvent.click(row.getByRole("button", { name: "Edit question" }));
  };
  it("shows the question on the Questions tab, also when its panel was already open", async () => {
    serve({ "answer-key classic 0": page([wrongKey]) });
    openSignals();

    await edit();

    expect(tab("Questions")).toHaveAttribute("aria-selected", "true");
    expect(tab("Questions")).toHaveFocus();
    expect(details()).toHaveTextContent(wrongKey.question.question);

    // Left in edit mode, then opened from the signal again.
    fireEvent.click(screen.getByRole("button", { name: /Edit$/ }));
    expect(panel().getByRole("combobox")).toBeInTheDocument();
    fireEvent.click(tab("Play signals"));
    await edit();

    expect(details()).toHaveTextContent(wrongKey.question.question);
    expect(panel().queryByRole("combobox")).toBeNull();
    expect(screen.getByRole("button", { name: /Delete/ })).toBeInTheDocument();
  });

  it("keeps what was typed in the editor while another tab is shown", async () => {
    serve({ "answer-key classic 0": page([wrongKey]) });
    openSignals();
    await edit();
    fireEvent.click(screen.getByRole("button", { name: /Edit$/ }));
    const typed = () => panel().getByDisplayValue("A shiba, typed here.");
    fireEvent.change(panel().getByDisplayValue("A shiba."), {
      target: { value: "A shiba, typed here." }
    });

    fireEvent.click(tab("Play signals"));
    fireEvent.click(tab("Questions"));

    expect(typed()).toBeInTheDocument();
  });

  it("shows a difficulty applied since the panel was opened", async () => {
    const sameQuestion = { ...wrongKey, question: relabel.question };
    const server = serve({
      "difficulty classic 0": page([relabel]),
      "answer-key classic 0": page([sameQuestion])
    });
    openSignals();
    const keyRow = await rowOf(
      "Possible wrong answer key",
      relabel.question.question
    );
    fireEvent.click(keyRow.getByRole("button", { name: "Edit question" }));
    expect(details()).toHaveTextContent(/Difficulty:\s*4/);
    fireEvent.click(tab("Play signals"));
    const row = await rowOf("Suggested difficulty", relabel.question.question);
    server.lists["difficulty classic 0"] = page();

    fireEvent.click(row.getByRole("button", { name: "Apply" }));
    await screen.findByText("No difficulty suggestions right now.");
    await act(async () => {});
    fireEvent.click(tab("Questions"));

    expect(details()).toHaveTextContent(/Difficulty:\s*1/);
  });
});

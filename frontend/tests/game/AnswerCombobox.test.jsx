import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AnswerCombobox from "../../src/components/game/quiz/AnswerCombobox.tsx";

// The server's part: each search waits here until the test answers it.
let searches;

const answerWith = (search, names) =>
  search.resolve({ ok: true, json: async () => names });

beforeEach(() => {
  vi.useFakeTimers();
  searches = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url, { signal }) =>
        new Promise((resolve) => {
          searches.push({ url, signal, resolve });
        })
    )
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Harness({ onSubmit = () => {}, disabled = false }) {
  const [value, setValue] = useState("");
  return (
    <AnswerCombobox
      label="Answer"
      value={value}
      onChange={setValue}
      onSubmit={onSubmit}
      disabled={disabled}
    />
  );
}

const input = () => screen.getByRole("combobox", { name: "Answer" });
const type = (text) => fireEvent.change(input(), { target: { value: text } });
const pause = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const press = (key) => fireEvent.keyDown(input(), { key });

async function typeAndHear(text, names) {
  type(text);
  await pause(150);
  await act(async () => answerWith(searches.at(-1), names));
}

describe("answer suggestions", () => {
  it("asks once for a burst of typing, after the 150 ms pause", async () => {
    render(<Harness />);

    type("pa");
    await pause(100);
    type("par");
    await pause(100);
    type("pari");
    await pause(149);
    expect(searches).toHaveLength(0);
    await pause(1);

    expect(searches).toHaveLength(1);
    expect(searches[0].url).toMatch(/\/api\/knowledgelobby\/search\?q=pari$/);
  });

  it("does not ask for fewer than 2 normalised characters", async () => {
    render(<Harness />);

    for (const text of ["a", " a ", "!!", "é"]) {
      type(text);
      await pause(300);
    }

    expect(searches).toHaveLength(0);
  });

  it("stops the earlier search and never shows its late reply over a newer one", async () => {
    render(<Harness />);

    type("ab");
    await pause(150);
    type("abc");
    await pause(150);
    expect(searches[0].signal.aborted).toBe(true);

    await act(async () => answerWith(searches[1], ["Abcd"]));
    await act(async () => answerWith(searches[0], ["Old"]));

    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Abcd"
    ]);
  });

  it("closes the list when the text gets too short again", async () => {
    render(<Harness />);
    await typeAndHear("pa", ["Paris"]);
    expect(input()).toHaveAttribute("aria-expanded", "true");

    type("p");

    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("shows no list when the search fails", async () => {
    render(<Harness />);
    type("pa");
    await pause(150);

    await act(async () =>
      searches[0].resolve({
        ok: false,
        status: 429,
        json: async () => ({ message: "Too many requests." })
      })
    );

    expect(input()).toHaveAttribute("aria-expanded", "false");
  });
});

describe("answer combobox keyboard and screen readers", () => {
  it("links the input to its listbox and the highlighted option", async () => {
    render(<Harness />);
    expect(input()).toHaveAttribute("aria-expanded", "false");

    await typeAndHear("pa", ["Paris", "Parma"]);
    const listbox = screen.getByRole("listbox");
    const [paris, parma] = screen.getAllByRole("option");
    expect(input()).toHaveAttribute("aria-expanded", "true");
    expect(input()).toHaveAttribute("aria-controls", listbox.id);
    expect(input()).not.toHaveAttribute("aria-activedescendant");

    press("ArrowDown");
    expect(input()).toHaveAttribute("aria-activedescendant", paris.id);
    expect(paris).toHaveAttribute("aria-selected", "true");
    expect(parma).toHaveAttribute("aria-selected", "false");

    press("ArrowDown");
    expect(input()).toHaveAttribute("aria-activedescendant", parma.id);

    press("ArrowUp");
    press("ArrowUp");
    expect(input()).not.toHaveAttribute("aria-activedescendant");
  });

  it("Enter takes a highlighted suggestion, and the next Enter sends it", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    await typeAndHear("pa", ["Paris", "Parma"]);

    press("ArrowDown");
    press("ArrowDown");
    press("Enter");
    expect(input()).toHaveValue("Parma");
    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(onSubmit).not.toHaveBeenCalled();

    press("Enter");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("Enter sends the typed text when no suggestion is highlighted", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    await typeAndHear("pa", ["Paris"]);

    press("Enter");

    expect(input()).toHaveValue("pa");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("Escape closes the list and keeps the text", async () => {
    render(<Harness />);
    await typeAndHear("pa", ["Paris"]);

    press("Escape");

    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(input()).toHaveValue("pa");
  });

  it("a click takes a suggestion", async () => {
    render(<Harness />);
    await typeAndHear("pa", ["Paris", "Parma"]);

    fireEvent.mouseDown(screen.getByRole("option", { name: "Parma" }));

    expect(input()).toHaveValue("Parma");
    expect(input()).toHaveAttribute("aria-expanded", "false");
  });

  it("typing again after a taken suggestion searches again", async () => {
    render(<Harness />);
    await typeAndHear("pa", ["Paris"]);
    press("ArrowDown");
    press("Enter");

    await typeAndHear("Paris!", ["Paris"]);

    expect(searches).toHaveLength(2);
    expect(input()).toHaveAttribute("aria-expanded", "true");
  });

  it("shows no list while disabled", async () => {
    const { rerender } = render(<Harness />);
    await typeAndHear("pa", ["Paris"]);

    rerender(<Harness disabled />);

    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(input()).toBeDisabled();
  });

  it("does not bring the old suggestions back when it is unlocked", async () => {
    const { rerender } = render(<Harness />);
    await typeAndHear("pa", ["Paris"]);

    rerender(<Harness disabled />);
    rerender(<Harness />);

    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("drops a search that is still waiting when it is locked", async () => {
    const { rerender } = render(<Harness />);
    type("pa");

    rerender(<Harness disabled />);
    await pause(150);

    expect(searches).toHaveLength(0);
  });
});

describe("answer combobox closing", () => {
  it("renders no list at all while there is nothing to suggest", async () => {
    const { container } = render(<Harness />);
    expect(container.querySelector(".input-dropdown")).toBeNull();

    await typeAndHear("pa", ["Paris"]);
    expect(container.querySelector(".input-dropdown")).not.toBeNull();

    press("Escape");
    expect(container.querySelector(".input-dropdown")).toBeNull();
  });

  it("a reply that comes after Escape does not open the list again", async () => {
    render(<Harness />);
    type("pa");
    await pause(150);

    press("Escape");
    await act(async () => answerWith(searches[0], ["Paris"]));

    expect(input()).toHaveAttribute("aria-expanded", "false");
    expect(searches[0].signal.aborted).toBe(true);
  });

  it("Escape before the pause ends cancels the search", async () => {
    render(<Harness />);
    type("pa");

    press("Escape");
    await pause(300);

    expect(searches).toHaveLength(0);
  });

  it("leaving the input closes the list", async () => {
    render(<Harness />);
    await typeAndHear("pa", ["Paris"]);

    fireEvent.blur(input());

    expect(input()).toHaveAttribute("aria-expanded", "false");
  });

  it("sending the typed text closes the list", async () => {
    render(<Harness />);
    await typeAndHear("pa", ["Paris"]);

    press("Enter");

    expect(input()).toHaveAttribute("aria-expanded", "false");
  });

  it("ignores Enter while an input method is composing text", async () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    await typeAndHear("pa", ["Paris"]);
    press("ArrowDown");

    fireEvent.keyDown(input(), { key: "Enter", isComposing: true });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(input()).toHaveValue("pa");
    expect(input()).toHaveAttribute("aria-expanded", "true");
  });
});

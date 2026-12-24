import React from "react";
import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HowToPlay from "../../src/components/game/HowToPlay.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const dialog = () => screen.queryByRole("dialog", { name: "How to play" });
const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <HowToPlay />
    </MemoryRouter>
  );

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const refuse = (method, name) =>
  vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new DOMException("refused", name);
  });

describe("How to play, on the first visit to the game page", () => {
  it("shows one tab per real mode with content from the mode definitions", () => {
    renderAt("/play");

    expect(dialog()).toBeInTheDocument();
    for (const tab of [
      "Solo Classic",
      "Solo Knowledge",
      "Co-op Classic",
      "Co-op Knowledge",
      "Versus Classic",
      "Versus Knowledge"
    ]) {
      expect(screen.getByRole("tab", { name: tab })).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("heading", { name: "Pick a mode" })
    ).not.toBeInTheDocument();
    // Solo Classic: goal, control and scoring from its definition.
    expect(
      screen.getByText(
        "Answer multiple-choice questions about memes in a timed format."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText("Select the correct option before the time runs out")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/within 3 seconds earns the full 100 points/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The lowest score for a correct answer is 40/)
    ).toBeInTheDocument();
  });

  it("switches to the chosen mode's goal, controls and scoring", () => {
    renderAt("/play");

    fireEvent.click(screen.getByRole("tab", { name: "Versus Knowledge" }));

    expect(
      screen.getByRole("tab", { name: "Versus Knowledge" })
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByText(
        "Compete against your friends and test your knowledge with open-ended questions."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText("Enter your answer before the time runs out")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Possible answers appear in a dropdown/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The top half of players by score win/)
    ).toBeInTheDocument();
  });

  it("points every tab at the one rendered panel", () => {
    renderAt("/play");
    const panel = screen.getByRole("tabpanel");

    for (const tab of screen.getAllByRole("tab")) {
      expect(tab).toHaveAttribute("aria-controls", panel.id);
    }
    expect(panel).toHaveAttribute(
      "aria-labelledby",
      "how-to-play-tab-solo-classic"
    );
  });

  it.each([
    ["ArrowRight", "Solo Knowledge"],
    ["End", "Versus Knowledge"]
  ])("moves to the next mode with %s", (key, expected) => {
    renderAt("/play");
    const first = screen.getByRole("tab", { name: "Solo Classic" });
    first.focus();

    fireEvent.keyDown(first, { key });

    const tab = screen.getByRole("tab", { name: expected });
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(tab).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      tab.id
    );
  });

  it("wraps both ways and jumps to the ends with Home and End", () => {
    renderAt("/play");
    const first = screen.getByRole("tab", { name: "Solo Classic" });
    const last = screen.getByRole("tab", { name: "Versus Knowledge" });
    first.focus();

    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(last).toHaveAttribute("aria-selected", "true");
    expect(last).toHaveFocus();

    fireEvent.keyDown(last, { key: "ArrowRight" });
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(first).toHaveFocus();

    fireEvent.keyDown(first, { key: "End" });
    expect(last).toHaveAttribute("aria-selected", "true");
    expect(last).toHaveFocus();

    fireEvent.keyDown(last, { key: "Home" });
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(first).toHaveFocus();
  });

  it("does not auto-open over the home page", () => {
    renderAt("/");

    expect(dialog()).not.toBeInTheDocument();
  });

  it.each([
    ["Got it", (name) => fireEvent.click(screen.getByText(name))],
    ["the cross", () => fireEvent.click(screen.getByLabelText("Close"))],
    ["Escape", () => fireEvent(dialog(), new Event("cancel"))]
  ])("closes with %s and is not shown again", (label, dismiss) => {
    renderAt("/play");

    dismiss(label);
    expect(dialog()).not.toBeInTheDocument();

    cleanup();
    renderAt("/play");
    expect(dialog()).not.toBeInTheDocument();
  });

  it("comes back when the page was left without closing it", () => {
    renderAt("/play");
    cleanup();

    renderAt("/play");

    expect(dialog()).toBeInTheDocument();
  });
});

describe("How to play, when the browser refuses storage", () => {
  it("counts as seen if the store cannot be read, so the page still shows", () => {
    refuse("getItem", "SecurityError");

    expect(() => renderAt("/play")).not.toThrow();
    expect(dialog()).not.toBeInTheDocument();
  });

  it("closes without an error if the closing cannot be saved", () => {
    refuse("setItem", "QuotaExceededError");
    const errors = [];
    const report = (event) => {
      errors.push(event.error);
      event.preventDefault();
    };
    window.addEventListener("error", report);
    renderAt("/play");

    fireEvent.click(screen.getByText("Got it"));
    window.removeEventListener("error", report);

    expect(errors).toEqual([]);
    expect(dialog()).not.toBeInTheDocument();
  });
});

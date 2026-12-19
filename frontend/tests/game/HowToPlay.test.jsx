import React from "react";
import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HowToPlay from "../../src/components/game/HowToPlay.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const dialog = () => screen.queryByRole("dialog", { name: "How to play" });

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const refuse = (method, name) =>
  vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new DOMException("refused", name);
  });

describe("How to play, on the first visit to the game page", () => {
  it("shows the three cards", () => {
    render(<HowToPlay />);

    expect(dialog()).toBeInTheDocument();
    for (const card of ["Pick a mode", "Answer fast", "Share the result"]) {
      expect(screen.getByRole("heading", { name: card })).toBeInTheDocument();
    }
  });

  it.each([
    ["Got it", (name) => fireEvent.click(screen.getByText(name))],
    ["the cross", () => fireEvent.click(screen.getByLabelText("Close"))],
    // What the browser sends a modal dialog for the Escape key.
    ["Escape", () => fireEvent(dialog(), new Event("cancel"))]
  ])("closes with %s and is not shown again", (label, dismiss) => {
    render(<HowToPlay />);

    dismiss(label);
    expect(dialog()).not.toBeInTheDocument();

    cleanup();
    render(<HowToPlay />);
    expect(dialog()).not.toBeInTheDocument();
  });

  it("comes back when the page was left without closing it", () => {
    render(<HowToPlay />);
    cleanup();

    render(<HowToPlay />);

    expect(dialog()).toBeInTheDocument();
  });
});

describe("How to play, when the browser refuses storage", () => {
  it("counts as seen if the store cannot be read, so the page still shows", () => {
    refuse("getItem", "SecurityError");

    expect(() => render(<HowToPlay />)).not.toThrow();
    expect(dialog()).not.toBeInTheDocument();
  });

  it("closes without an error if the closing cannot be saved", () => {
    refuse("setItem", "QuotaExceededError");
    // A click handler's error does not reach the caller: the window reports it.
    const errors = [];
    const report = (event) => {
      errors.push(event.error);
      event.preventDefault();
    };
    window.addEventListener("error", report);
    render(<HowToPlay />);

    fireEvent.click(screen.getByText("Got it"));
    window.removeEventListener("error", report);

    expect(errors).toEqual([]);
    expect(dialog()).not.toBeInTheDocument();
  });
});

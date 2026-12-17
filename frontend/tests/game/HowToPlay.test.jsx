import React from "react";
import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HowToPlay from "../../src/components/game/HowToPlay.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const dialog = () => screen.queryByRole("dialog", { name: "How to play" });

beforeEach(() => localStorage.clear());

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

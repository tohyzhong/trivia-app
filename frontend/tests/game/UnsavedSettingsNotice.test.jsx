import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSocket } from "./fakeSocket";
import {
  field,
  noDialog,
  openLobby,
  paths,
  press,
  questions,
  stubDialog,
  type,
  unsaved
} from "./unsavedSettingsHarness";

let fakeSocket = createFakeSocket();

vi.mock("../../src/context/useSocket", () => ({
  useSocket: () => fakeSocket
}));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
// Entrance animations start invisible and never run here.
vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      layout: _layout,
      ...props
    }) => <div {...props} />
  },
  AnimatePresence: ({ children }) => children
}));

beforeEach(() => {
  fakeSocket = createFakeSocket({ lobbyId: "L1" });
  stubDialog();
});

afterEach(() => vi.unstubAllGlobals());

describe("The unsaved changes notice", () => {
  it("comes with Undo Changes, which restores every field", async () => {
    await openLobby();
    expect(unsaved()).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Undo Changes" })
    ).not.toBeInTheDocument();
    type("Lobby Name:", "Saturday quiz");
    type("Number of Questions:", "5");
    fireEvent.click(screen.getByRole("checkbox", { name: "Public" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Testing" }));
    expect(unsaved()).toBeVisible();

    await press("Undo Changes");

    expect(field("Lobby Name:")).toHaveValue("Friday quiz");
    expect(questions()).toHaveValue(10);
    expect(screen.getByRole("checkbox", { name: "Public" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Testing" })).toBeChecked();
    expect(unsaved()).not.toBeInTheDocument();
    expect(paths()).toEqual([]);
  });

  it("goes when a value is changed back by hand", async () => {
    await openLobby();
    type("Number of Questions:", "5");
    type("Number of Questions:", "10");
    // Unticking and ticking again moves the category to the end of the list.
    fireEvent.click(screen.getByRole("checkbox", { name: "General" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "General" }));

    expect(unsaved()).not.toBeInTheDocument();
    await press("Start");
    noDialog();
  });

  it("is not shown to a guest, who sees no dialog either", async () => {
    await openLobby({ host: "bob" });

    expect(unsaved()).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Start" })
    ).not.toBeInTheDocument();
    noDialog();
  });
});

describe("A short loss of connection", () => {
  const reconnect = async () => {
    fakeSocket.connected = false;
    await act(async () => fakeSocket.fire("disconnect", "transport close"));
    fakeSocket.connected = true;
    await act(async () => fakeSocket.fire("connect"));
  };

  it("keeps what the host has typed", async () => {
    await openLobby();
    type("Number of Questions:", "5");

    await reconnect();

    expect(questions()).toHaveValue(5);
  });

  it("closes an open question and does not bring it back", async () => {
    await openLobby();
    type("Number of Questions:", "5");
    await press("Start");

    await reconnect();

    noDialog();
    expect(questions()).toHaveValue(5);
    expect(paths()).toEqual([]);
  });

  it("keeps the draft when the same settings arrive again, not when others do", async () => {
    const settings = await openLobby();
    type("Number of Questions:", "5");

    await act(async () =>
      fakeSocket.fire("updateSettings", { gameSettings: { ...settings } })
    );
    expect(questions()).toHaveValue(5);

    await act(async () =>
      fakeSocket.fire("updateSettings", {
        gameSettings: { ...settings, difficulty: 4 }
      })
    );
    expect(questions()).toHaveValue(10);
    expect(field("Difficulty:")).toHaveValue(4);
  });
});

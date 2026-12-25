import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";
import { stubPhone } from "../utils/phone";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));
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

const joined = { sender: "System", message: "guest2 joined.", system: true };
const said = (sender, message) => ({ sender, message });

const panel = (chat, playerStates) => (
  <Provider store={store}>
    <GameChat
      lobbyId="L1"
      chatMessages={chat}
      playerStates={playerStates}
      gameType="versus-classic"
    />
  </Provider>
);

const button = (name) => screen.getByRole("button", { name });
const chatInput = () =>
  screen.getByPlaceholderText("Type your message here...");

let resize;

beforeEach(() => {
  ({ resize } = stubPhone());
  store.dispatch(setUser({ username: "host1", role: "user" }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Chat sheet on a phone", () => {
  it("stays closed until its tab is pressed", () => {
    render(panel([]));

    expect(button("Chat")).toHaveAttribute("aria-expanded", "false");
    expect(chatInput()).not.toBeVisible();

    fireEvent.click(button("Chat"));

    expect(button("Chat")).toHaveAttribute("aria-expanded", "true");
    expect(chatInput()).toBeVisible();
  });

  it.each([
    ["its close button", () => fireEvent.click(button("Close chat"))],
    ["Escape", () => fireEvent.keyDown(chatInput(), { key: "Escape" })]
  ])("closes by %s and returns focus to the tab", (_way, close) => {
    render(panel([]));
    fireEvent.click(button("Chat"));

    close();

    expect(chatInput()).not.toBeVisible();
    expect(button("Chat")).toHaveFocus();
  });

  it("takes focus when it opens, so Escape closes it at once", () => {
    render(panel([]));

    fireEvent.click(button("Chat"));
    expect(button("Close chat")).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });

    expect(chatInput()).not.toBeVisible();
    expect(button("Chat")).toHaveFocus();
  });

  // A press on empty space focuses the sheet itself, which must still hear the key.
  it("closes by Escape after a press on empty space", () => {
    render(panel([]));
    fireEvent.click(button("Chat"));
    const sheet = screen.getByRole("region", { name: "Chat" });

    sheet.focus();
    expect(sheet).toHaveFocus();
    fireEvent.keyDown(sheet, { key: "Escape" });

    expect(chatInput()).not.toBeVisible();
  });

  it("keeps a half-typed message and its list when the window changes width", () => {
    render(panel([said("guest2", "hi")]));
    fireEvent.click(button("Chat"));
    fireEvent.change(chatInput(), { target: { value: "half ty" } });
    const input = chatInput();
    const line = screen.getByText("hi");

    for (const phone of [false, true]) {
      act(() => resize(phone));

      expect(chatInput()).toBe(input);
      expect(input).toBeVisible();
      expect(input).toHaveValue("half ty");
      // The same list stays watched, so it still follows the newest message.
      expect(screen.getByText("hi")).toBe(line);
    }
  });

  it("does not count messages shown on a wide screen as unread", () => {
    const { rerender } = render(panel([]));

    act(() => resize(false));
    rerender(panel([said("guest2", "seen")]));
    act(() => resize(true));

    expect(button("Chat")).toHaveTextContent(/^Chat$/);
  });

  it("still counts after the oldest messages have left the history", () => {
    const line = (second) => ({
      ...said("guest2", "go"),
      timestamp: `2026-01-01T00:00:0${second}.000Z`
    });
    const { rerender } = render(panel([line(1), line(2)]));

    rerender(panel([line(2), line(3)]));

    expect(button("Chat, 1 unread")).toBeVisible();
  });

  it("counts other players' messages that arrive while it is closed", () => {
    const history = [said("guest2", "hi")];
    const { rerender } = render(panel(history));
    expect(button("Chat")).toBeVisible();

    const more = [
      ...history,
      joined,
      said("host1", "mine"),
      said("guest2", "ready?"),
      said("guest2", "go")
    ];
    rerender(panel(more));
    expect(button("Chat, 2 unread")).toHaveTextContent("Chat 2");

    fireEvent.click(button("Chat, 2 unread"));
    rerender(panel([...more, said("guest2", "now")]));
    fireEvent.click(button("Chat"));

    expect(button("Chat")).toHaveTextContent(/^Chat$/);
  });
});

describe("Scores and chat tabs in a game on a phone", () => {
  it("shows one panel at a time", () => {
    render(panel([], { guest2: { score: 7, answerHistory: {} } }));
    expect(screen.getByText("7")).not.toBeVisible();

    fireEvent.click(button("Scores"));
    expect(screen.getByText("7")).toBeVisible();
    expect(chatInput()).not.toBeVisible();

    fireEvent.click(button("Chat"));
    expect(screen.getByText("7")).not.toBeVisible();
    expect(chatInput()).toBeVisible();
  });
});

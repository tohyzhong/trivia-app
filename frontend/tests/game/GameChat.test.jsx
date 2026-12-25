import "@testing-library/jest-dom";
import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearLobby } from "../../src/redux/lobbySlice";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const renderChat = (chatMessages) =>
  render(
    <Provider store={store}>
      <GameChat lobbyId="abc123" chatMessages={chatMessages} />
    </Provider>
  );

describe("GameChat message rendering", () => {
  it("renders a string message", () => {
    renderChat([{ sender: "alice", message: "hello" }]);

    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("renders a numeric message as text without throwing", () => {
    renderChat([{ sender: "alice", message: 123 }]);

    expect(screen.getByText("123")).toBeInTheDocument();
  });

  it("renders a missing sender as blank, not 'undefined'", () => {
    renderChat([{ message: "hi" }]);

    expect(screen.getByText("hi")).toBeInTheDocument();
    expect(screen.queryByText("undefined")).not.toBeInTheDocument();
  });

  it("styles only a flagged line as a system line", () => {
    renderChat([
      { sender: "System", system: true, message: "bob has connected." },
      { sender: "System", message: "System" },
      { sender: "carol", message: "System" }
    ]);

    const line = (text) => screen.getByText(text).closest(".chat-message");
    expect(line("bob has connected.")).toHaveClass("system");
    const [typedBySystem, typedByCarol] = screen.getAllByText("System", {
      selector: ".chat-text"
    });
    expect(typedBySystem.closest(".chat-message")).toHaveClass("other");
    expect(typedByCarol.closest(".chat-message")).toHaveClass("other");
    expect(screen.getByAltText("System")).toBeInTheDocument();
  });

  it("renders an object message and sender without throwing", () => {
    renderChat([{ sender: { a: 1 }, message: { a: 1 } }, { sender: "bob" }]);

    expect(screen.getAllByText("[object Object]").length).toBeGreaterThan(0);
  });
});

describe("GameChat sending", () => {
  const input = () => screen.getByPlaceholderText("Type your message here...");
  const send = () => screen.getByRole("button", { name: "Send" });
  const type = (text) => fireEvent.change(input(), { target: { value: text } });

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({}) }))
    );
    store.dispatch(setUser({ username: "alice", verified: true }));
    // An unsent line is kept in the store, so one test's typing would reach the next.
    store.dispatch(clearLobby());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps Send disabled while the box is empty or only spaces", () => {
    renderChat([]);
    expect(send()).toBeDisabled();

    type("   ");
    expect(send()).toBeDisabled();

    type("hi");
    expect(send()).toBeEnabled();
  });

  it("sends nothing for an empty box", () => {
    renderChat([]);

    fireEvent.click(send());
    fireEvent.keyDown(input(), { key: "Enter" });

    expect(fetch).not.toHaveBeenCalled();
  });

  it("limits a message to 300 characters", () => {
    renderChat([]);

    expect(input()).toHaveAttribute("maxlength", "300");
  });

  it("sends the typed message and empties the box", async () => {
    renderChat([]);
    type("hello");

    fireEvent.click(send());

    await waitFor(() => expect(input()).toHaveValue(""));
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      player: "alice",
      message: "hello"
    });
  });
});

describe("GameChat scrolling", () => {
  afterEach(() => vi.unstubAllGlobals());

  // jsdom has no layout: the test gives the message list a height and a scroll position.
  const messageList = () => document.querySelector(".game-lobby-chat-messages");
  const fakeLayout = (list, { scrollHeight, clientHeight, scrollTop }) => {
    let top = scrollTop;
    Object.defineProperties(list, {
      scrollHeight: { get: () => scrollHeight, configurable: true },
      clientHeight: { get: () => clientHeight, configurable: true },
      scrollTop: {
        get: () => top,
        set: (value) => (top = value),
        configurable: true
      }
    });
    fireEvent.scroll(list);
  };
  const lines = (count) =>
    Array.from({ length: count }, (_, i) => ({
      sender: "bob",
      message: `line ${i}`
    }));
  const renderTwice = (position) => {
    const view = render(
      <Provider store={store}>
        <GameChat lobbyId="abc123" chatMessages={lines(3)} />
      </Provider>
    );
    fakeLayout(messageList(), position);
    view.rerender(
      <Provider store={store}>
        <GameChat lobbyId="abc123" chatMessages={lines(4)} />
      </Provider>
    );
    return messageList();
  };

  it("follows a new message when the reader is at the bottom", () => {
    const list = renderTwice({
      scrollHeight: 1000,
      clientHeight: 200,
      scrollTop: 800
    });

    expect(list.scrollTop).toBe(1000);
  });

  it("counts a reader 8 px above the end as at the bottom", () => {
    const list = renderTwice({
      scrollHeight: 1000,
      clientHeight: 200,
      scrollTop: 792
    });

    expect(list.scrollTop).toBe(1000);
  });

  it("leaves a reader who scrolled up where they are", () => {
    const list = renderTwice({
      scrollHeight: 1000,
      clientHeight: 200,
      scrollTop: 100
    });

    expect(list.scrollTop).toBe(100);
  });

  const view = (count) => (
    <Provider store={store}>
      <GameChat lobbyId="abc123" chatMessages={lines(count)} />
    </Provider>
  );

  it("follows a new message for a reader who has not scrolled yet", () => {
    const { rerender } = render(view(3));
    const list = messageList();
    Object.defineProperty(list, "scrollHeight", { get: () => 1000 });

    rerender(view(4));

    expect(list.scrollTop).toBe(1000);
  });

  it("follows the reader's own message even after they scrolled up", async () => {
    store.dispatch(setUser({ username: "alice", verified: true }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({}) }))
    );
    const { rerender } = render(view(3));
    const list = messageList();
    fakeLayout(list, { scrollHeight: 1000, clientHeight: 200, scrollTop: 100 });
    const box = screen.getByPlaceholderText("Type your message here...");

    fireEvent.change(box, { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(box).toHaveValue(""));
    rerender(view(4));

    expect(list.scrollTop).toBe(1000);
  });

  it("follows a new message once the list has been resized so the reader is at the bottom", () => {
    let resized;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback) {
          this.callback = callback;
        }
        // Only a watched element reports a change of size.
        observe() {
          resized = this.callback;
        }
        disconnect() {}
      }
    );
    const { rerender } = render(view(3));
    const list = messageList();
    fakeLayout(list, { scrollHeight: 1000, clientHeight: 200, scrollTop: 100 });

    // The list becomes as tall as the reader's position needs, with no scroll event.
    Object.defineProperty(list, "clientHeight", {
      get: () => 900,
      configurable: true
    });
    act(() => resized?.());
    rerender(view(4));

    expect(list.scrollTop).toBe(1000);
  });

  it("opens a list that was hidden at its newest message", () => {
    let resized;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback) {
          this.callback = callback;
        }
        observe() {
          resized = this.callback;
        }
        disconnect() {}
      }
    );
    render(view(3));
    // A hidden list measures nothing; shown, it has a height and is at the top, with no scroll event.
    const list = messageList();
    Object.defineProperties(list, {
      scrollHeight: { get: () => 1000 },
      clientHeight: { get: () => 200 },
      scrollTop: { value: 0, writable: true }
    });

    act(() => resized?.());

    expect(list.scrollTop).toBe(1000);
  });
});

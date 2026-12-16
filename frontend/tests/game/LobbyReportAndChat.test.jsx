import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import ReportUser from "../../src/components/game/gamelobby/ReportUser.tsx";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const answers = (ok, message) => async () => ({
  ok,
  json: async () => ({ message })
});

const signIn = (chatBan) =>
  store.dispatch(setUser({ username: "alice", verified: true, chatBan }));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(answers(true)));
  signIn(false);
  store.dispatch({ type: "error/clearError" });
});

afterEach(() => vi.unstubAllGlobals());

const shown = (errorMessage, success) =>
  waitFor(() =>
    expect(store.getState().error).toMatchObject({ errorMessage, success })
  );

describe("Reporting a lobby player", () => {
  const sendReport = () => {
    render(
      <Provider store={store}>
        <ReportUser username="troll" lobbyId="abc123" setActive={vi.fn()} />
      </Provider>
    );
    fireEvent.click(
      screen.getByLabelText("Harassment or Abusive Communications")
    );
    fireEvent.click(screen.getByLabelText("Spam"));
    fireEvent.click(screen.getByRole("button", { name: /report player/i }));
  };

  it("sends the ticked reasons with the lobby it happened in", async () => {
    sendReport();

    await shown("User reported successfully.", true);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("http://api.test/api/profile/report");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      reported: "troll",
      source: "lobby",
      lobbyId: "abc123",
      reasons: ["Harassment or Abusive Communications", "Spam"]
    });
  });

  it("shows why when the server refuses", async () => {
    fetch.mockImplementation(answers(false, "Too many requests."));

    sendReport();

    await shown("Failed to report user: Too many requests.", false);
  });

  it("cannot be sent again while it is being sent", async () => {
    let finish;
    fetch.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ ok: true, json: async () => ({}) });
      })
    );

    sendReport();
    const button = screen.getByRole("button", { name: /report player/i });

    expect(button).toBeDisabled();
    finish();
    await waitFor(() => expect(button).toBeEnabled());
  });
});

describe("Lobby chat entry", () => {
  const renderChat = () =>
    render(
      <Provider store={store}>
        <GameChat lobbyId="abc123" chatMessages={[]} />
      </Provider>
    );
  const box = () => screen.getByPlaceholderText("Type your message here...");
  const type = (text) => fireEvent.change(box(), { target: { value: text } });

  it.each([
    [true, 1],
    [false, 0]
  ])("shows the ban notice when chat banned is %s", (chatBan, notices) => {
    signIn(chatBan);

    renderChat();

    expect(
      screen.queryAllByText("You are currently chat banned.")
    ).toHaveLength(notices);
  });

  it("keeps the typed message and says why when sending is refused", async () => {
    fetch.mockImplementation(answers(false, "Slow down."));
    renderChat();
    type("hello");

    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await shown("Slow down.", false);
    expect(box()).toHaveValue("hello");
  });

  it("sends the message on Enter", async () => {
    renderChat();
    type("hello");

    fireEvent.keyDown(box(), { key: "Enter" });

    await waitFor(() => expect(box()).toHaveValue(""));
    expect(fetch.mock.calls[0][0]).toBe(
      "http://api.test/api/lobby/chat/abc123"
    );
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      player: "alice",
      message: "hello"
    });
  });
});

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { setLobby } from "../../src/redux/lobbySlice";
import GameLobby from "../../src/components/game/gamelobby/GameLobby.tsx";
import { WithDraft } from "./WithDraft";
import { stubPhone } from "../utils/phone";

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

const settings = {
  name: "host1's Lobby",
  numQuestions: 10,
  timePerQuestion: 30,
  difficulty: 3,
  categories: ["General"],
  publicVisible: true
};
const lobby = (chat) => (
  <Provider store={store}>
    <MemoryRouter>
      <WithDraft settings={settings}>
        {(draft) => (
          <GameLobby
            draft={draft}
            lobbyId="L1"
            lobbySettings={settings}
            lobbyUsers={{ host1: { ready: false }, guest2: { ready: true } }}
            joinRequests={{}}
            lobbyChat={chat}
            profilePictures={{}}
            gameType="coop-classic"
            handleLeave={vi.fn()}
            host="host1"
          />
        )}
      </WithDraft>
    </MemoryRouter>
  </Provider>
);

const button = (name) => screen.getByRole("button", { name });
const questions = () => screen.getByLabelText(/Number of Questions/);
const chatInput = () =>
  screen.getByPlaceholderText("Type your message here...");

beforeEach(() => {
  store.dispatch(setUser({ username: "host1", role: "user" }));
  store.dispatch(setLobby({ categories: ["General"], powerups: {} }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The elements come in this order for a screen reader and the Tab key. */
const expectInReadingOrder = (...elements) => {
  for (let i = 1; i < elements.length; i++) {
    expect(
      elements[i - 1].compareDocumentPosition(elements[i]) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  }
};

describe("Lobby sections on a phone", () => {
  beforeEach(stubPhone);

  it("opens on the players, with the settings folded to one line", () => {
    render(lobby([]));

    expect(button("Players")).toHaveAttribute("aria-expanded", "true");
    expect(button("Settings")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("guest2")).toBeVisible();
    expect(screen.getByText("2 / 10")).toBeVisible();
    expect(questions()).not.toBeVisible();
    expect(
      screen.getByText("Classic · 10 questions · 30 s · difficulty 3")
    ).toBeVisible();
    expect(screen.getByText("host1's Lobby")).toBeVisible();
    expect(button("Copy link")).toBeVisible();
  });

  it("folds one section when the other opens", () => {
    render(lobby([]));

    fireEvent.click(button("Settings"));

    expect(button("Players")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("guest2")).not.toBeVisible();
    expect(questions()).toBeVisible();
    expect(screen.queryByText(/Classic · /)).not.toBeInTheDocument();

    fireEvent.click(button("Players"));

    expect(questions()).not.toBeVisible();
    expect(screen.getByText("guest2")).toBeVisible();
  });

  it("keeps the order and the invite link when the open section is folded", () => {
    render(lobby([]));

    fireEvent.click(button("Players"));

    expectInReadingOrder(button("Players"), button("Settings"));
    expect(screen.getByText("host1's Lobby")).toBeVisible();
    expect(button("Copy link")).toBeVisible();
  });

  it("reads Leave, then the players, then Ready and Start", () => {
    render(lobby([]));

    expectInReadingOrder(
      button("Leave"),
      button("Copy link"),
      button("Players"),
      screen.getByText("guest2"),
      button("Settings"),
      button("Ready"),
      button("Start")
    );
  });

  it("reads Leave, then the open settings, then Ready and Start", () => {
    render(lobby([]));

    fireEvent.click(button("Settings"));

    expectInReadingOrder(
      button("Leave"),
      button("Settings"),
      questions(),
      button("Players"),
      button("Ready"),
      button("Start")
    );
  });

  it.each(["Players", "Settings"])(
    "keeps Ready, Start and Leave reachable after %s is toggled",
    (section) => {
      render(lobby([]));

      fireEvent.click(button(section));

      for (const name of ["Ready", "Start", "Leave"]) {
        expect(button(name)).toBeVisible();
        expect(button(name)).toBeEnabled();
      }
    }
  );
});

describe("Lobby on a wide screen", () => {
  it("shows every panel, with no fold or tab buttons", () => {
    render(lobby([]));

    expect(questions()).toBeVisible();
    expect(screen.getByText("guest2")).toBeVisible();
    expect(chatInput()).toBeVisible();
    for (const name of ["Players", "Settings", "Chat"])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
});

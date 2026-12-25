import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { setGuest, setUser } from "../../src/redux/userSlice";
import { setLobby } from "../../src/redux/lobbySlice";
import { clearError } from "../../src/redux/errorSlice";
import GameMainpage from "../../src/components/game/GameMainpage.tsx";
import CurrencyBar from "../../src/components/game/subcomponents/CurrencyBar.tsx";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";
import GameSettings from "../../src/components/game/gamelobby/GameSettings.tsx";
import { WithDraft } from "./WithDraft";

vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const NAME = "Guest-ABCD2345";

const show = (ui) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/play"]}>
        <Routes>
          <Route path="/play" element={ui} />
          <Route path="/auth/signup" element={<div>Sign-up page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const message = () => store.getState().error.errorMessage;

// The sign-up button of the box headed `title`.
const signUpBeside = (title) =>
  within(
    screen
      .getByRole("heading", { name: title })
      .closest(".mode-card, .join-code")
  ).getByRole("button", { name: /^Sign\sup$/ });

beforeEach(() => {
  store.dispatch(clearError());
  store.dispatch(
    setLobby({
      lobbyId: "L1",
      categories: ["General", "Community"],
      currency: 0,
      powerups: {},
      status: "waiting"
    })
  );
  store.dispatch(setGuest(NAME));
});

describe("a guest on the main page", () => {
  it("is offered sign-up in place of the box for a room code", () => {
    show(<GameMainpage />);

    expect(
      screen.queryByRole("textbox", { name: "Join with code" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Joining a lobby needs an account.")
    ).toBeInTheDocument();
    fireEvent.click(signUpBeside("Join with code"));

    expect(screen.getByText("Sign-up page")).toBeInTheDocument();
    expect(message()).toBe("Create a free account to join a lobby.");
  });

  it("is told Multiplayer takes an account, and is taken to sign up", () => {
    show(<GameMainpage />);

    expect(
      screen.queryByRole("button", { name: "Play Multiplayer!" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Co-op and versus need an account.")
    ).toBeInTheDocument();
    fireEvent.click(signUpBeside("Multiplayer Mode"));

    expect(screen.getByText("Sign-up page")).toBeInTheDocument();
    expect(message()).toBe("Create a free account to play with others.");
  });

  it("keeps Solo Mode", async () => {
    show(<GameMainpage />);

    fireEvent.click(screen.getByRole("button", { name: "Play Solo!" }));

    expect(await screen.findByText("Classic")).toBeInTheDocument();
  });
});

describe("the currency bar of a guest", () => {
  it("has a locked shop that says why and does not open", () => {
    show(<CurrencyBar />);

    const shop = screen.getByRole("button", {
      name: "Sign up to use the shop"
    });
    expect(shop).toHaveTextContent("Sign up");
    fireEvent.click(shop);

    expect(message()).toBe("Create a free account to use the shop.");
    expect(
      screen.queryByRole("heading", { name: "Shop" })
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("shows no power-ups and no counts", () => {
    const { container } = show(<CurrencyBar />);

    expect(
      screen.queryByRole("button", { name: /Hint Boost|Add Time|Double/ })
    ).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent("undefined");
  });

  it("stays whole for an account", () => {
    store.dispatch(setUser({ username: "alice", verified: true }));

    show(<CurrencyBar />);

    expect(
      screen.getByRole("button", { name: /^Hint Boost/ })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign up to use the shop" })
    ).not.toBeInTheDocument();
  });
});

describe("chat for a guest", () => {
  const PLAYER = { score: 7, correct: 1 };

  it("is not shown in the lobby", () => {
    const { container } = show(<GameChat lobbyId="L1" chatMessages={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("is not shown beside the scores, which stay", () => {
    show(
      <GameChat
        lobbyId="L1"
        chatMessages={[]}
        playerStates={{ [NAME]: PLAYER }}
        gameType="solo-classic"
      />
    );

    expect(screen.getByText("Score Summary")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Send" })
    ).not.toBeInTheDocument();
  });
});

describe("Community for a guest", () => {
  const SAVED = {
    numQuestions: 5,
    timePerQuestion: 20,
    difficulty: 3,
    categories: ["General"],
    community: false,
    name: "Friday",
    publicVisible: false
  };
  const settings = (gameType) => (
    <WithDraft settings={SAVED}>
      {(draft) => (
        <GameSettings
          lobbyId="L1"
          host={NAME}
          gameType={gameType}
          gameSettings={SAVED}
          draft={draft}
        />
      )}
    </WithDraft>
  );

  it.each([
    ["solo-classic", "Community"],
    ["solo-knowledge", /Disabled|Enabled/]
  ])("is refused in %s before anything is saved", (gameType, name) => {
    show(settings(gameType));
    const box = screen.getByRole("checkbox", { name });

    fireEvent.click(box);

    expect(box).not.toBeChecked();
    expect(message()).toBe("Community mode needs an account.");
    expect(screen.getByRole("button", { name: "Update Settings" })).toHaveClass(
      "disabled"
    );
  });
});

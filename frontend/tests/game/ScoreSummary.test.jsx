import "@testing-library/jest-dom";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const renderSummary = (playerStates, gameType = "versus-classic", players) =>
  render(
    <Provider store={store}>
      <GameChat
        lobbyId="abc123"
        chatMessages={[]}
        playerStates={playerStates}
        gameType={gameType}
        players={players}
      />
    </Provider>
  );

const player = (score, rest) => ({ score, answerHistory: {}, ...rest });
const row = (username) =>
  screen
    .getByText(new RegExp(`^${username}( \\(left\\))?$`))
    .closest(".player-stat-row");

describe("Score summary", () => {
  it("lists players from the highest score down", () => {
    renderSummary({ amy: player(10), bob: player(90), cat: player(50) });

    expect(
      screen.getAllByText(/^(amy|bob|cat)$/).map((name) => name.textContent)
    ).toEqual(["bob", "cat", "amy"]);
  });

  it("shows each player's score outside co-op", () => {
    renderSummary({ amy: player(90) }, "versus-classic");

    expect(within(row("amy")).getByText("90")).toBeInTheDocument();
  });

  it("hides each player's score in co-op", () => {
    renderSummary({ amy: player(90) }, "coop-classic");

    expect(within(row("amy")).queryByText("90")).not.toBeInTheDocument();
  });

  it("dots the last five answers, oldest first", () => {
    const answerHistory = {
      1: "wrong",
      2: "wrong",
      3: "correct",
      4: "wrong",
      5: "correct",
      9: "missed",
      10: "correct"
    };

    renderSummary({ amy: player(0, { answerHistory }) });

    const dots = row("amy").querySelectorAll(".answer-dot");
    expect(dots).toHaveLength(5);
    ["dot-green", "dot-red", "dot-green", "dot-grey", "dot-green"].forEach(
      (colour, index) => expect(dots[index]).toHaveClass(colour)
    );
  });

  it("marks a player who left", () => {
    renderSummary({ amy: player(0, { absent: true }), bob: player(0) });

    expect(row("amy")).toHaveTextContent("amy (left)");
    expect(row("bob")).not.toHaveTextContent("(left)");
  });

  it("ticks a player who is ready", () => {
    renderSummary({ amy: player(0, { ready: true }), bob: player(0) });

    expect(within(row("amy")).getByText("✓")).toBeInTheDocument();
    expect(within(row("bob")).queryByText("✓")).not.toBeInTheDocument();
  });
});

// The strip reads the lobby's members, which the server fixes at the join and after each match:
// what the viewer puts on elsewhere changes nothing here.
describe("what a player wears, beside a question", () => {
  it("shows the frame and the aura, and no title plate", () => {
    renderSummary({ amy: player(90) }, "versus-classic", {
      amy: {
        level: 9,
        prestige: 3,
        equipped: {
          frame: "gigachad-gold",
          colour: "sigma-cyan",
          title: "main-character"
        }
      }
    });

    expect(
      within(row("amy")).getByRole("img", {
        name: "Gigachad Gold frame, Main Character title, prestige 3"
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText("amy").closest(".cosmetic-aura-name")
    ).not.toBeNull();
    expect(screen.queryByText("Main Character")).not.toBeInTheDocument();
  });
});

describe("the player's own row in the strip", () => {
  it("says so in a word, which no aura can paint over", () => {
    store.dispatch(setUser({ username: "amy", verified: true }));

    renderSummary({ amy: player(90), bob: player(10) });

    expect(within(row("amy")).getByText("You")).toBeInTheDocument();
    expect(within(row("bob")).queryByText("You")).not.toBeInTheDocument();
  });
});

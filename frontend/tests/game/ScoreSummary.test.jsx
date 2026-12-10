import "@testing-library/jest-dom";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const renderSummary = (playerStates, gameType = "versus-classic") =>
  render(
    <Provider store={store}>
      <GameChat
        lobbyId="abc123"
        chatMessages={[]}
        playerStates={playerStates}
        gameType={gameType}
      />
    </Provider>
  );

const player = (score, rest) => ({ score, answerHistory: {}, ...rest });
const row = (username) =>
  screen.getByAltText(username).closest(".player-stat-row");

describe("Score summary", () => {
  it("lists players from the highest score down", () => {
    renderSummary({ amy: player(10), bob: player(90), cat: player(50) });

    expect(
      screen.getAllByRole("img").map((image) => image.getAttribute("alt"))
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

import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import { createFakeSocket } from "./fakeSocket";
import { resetStore } from "./lobbySessionHarness";
import { stubPhone } from "../utils/phone";
import { everyone, openLobby, result } from "./resultsHarness";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

beforeEach(() => {
  sessionStorage.clear();
  resetStore("alex");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// The averages are the server's: they are not what these scores would work out to.
const teamsMatch = (averages, winner) => {
  const of = (score, team) => ({
    ...result(score, 5, 2, 10),
    team,
    teamAverage: averages[team],
    teamWon: team === winner
  });
  return {
    qaplayer5: of(840, "A"),
    sam: of(780, "A"),
    alex: of(780, "B"),
    mia: of(610, "B")
  };
};

const finished = (lastMatch) => ({
  gameState: { v: 5, currentQuestion: 0, playerStates: {}, lastMatch }
});

const LINE = /Team [AB] wins|Draw/;

describe("The results of a teams match", () => {
  it.each([
    [
      "the reader's team winning",
      { A: 300, B: 333.3333 },
      "B",
      "Team B wins, average 333.33 to 300."
    ],
    [
      "the reader's team losing",
      { A: 400, B: 300 },
      "A",
      "Team A wins, average 400 to 300."
    ],
    ["a draw", { A: 300, B: 300 }, null, "Draw: both teams averaged 300."]
  ])("say which team won with %s", async (_case, averages, winner, line) => {
    await openLobby(finished(teamsMatch(averages, winner)));

    const said = screen.getByText(line);
    expect(said.closest("[aria-live]")).toBeNull();
    expect(
      said.compareDocumentPosition(screen.getByRole("list", { name: "Podium" }))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("say which team won on a phone too", async () => {
    stubPhone();
    await openLobby(finished(teamsMatch({ A: 400, B: 300 }, "A")));

    expect(
      screen.getByText("Team A wins, average 400 to 300.")
    ).toBeInTheDocument();
  });

  const summaryOf = (team) => within(screen.getByRole("group", { name: team }));

  it("group the score summary beside them by team, with the server's averages", async () => {
    await openLobby(finished(teamsMatch({ A: 400, B: 300 }, "A")));

    expect(summaryOf("Team A").getByText("Average 400")).toBeInTheDocument();
    expect(summaryOf("Team B").getByText("Average 300")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^All/ })).toBeNull();
  });

  it("keep a member who has left in their team", async () => {
    const players = everyone(false);
    delete players.mia;
    await openLobby({
      ...finished(teamsMatch({ A: 400, B: 300 }, "A")),
      players
    });

    expect(
      screen.getByText("Team A wins, average 400 to 300.")
    ).toBeInTheDocument();
    expect(summaryOf("Team B").getByText("mia (left)")).toBeInTheDocument();
    expect(summaryOf("Team B").getByText("Average 300")).toBeInTheDocument();
  });

  it("say nothing of teams after a match without them", async () => {
    await openLobby();

    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Team/ })).toBeNull();
  });
});

describe("A running teams match", () => {
  it("shows the lines of the reader's team under Team", async () => {
    await openLobby({
      status: "in-progress",
      gameSettings: { timePerQuestion: 30, numQuestions: 10 },
      gameState: {
        v: 5,
        currentQuestion: 1,
        question: {
          question: "Which is it?",
          options: ["a", "b", "c", "d"],
          difficulty: 1,
          category: "General"
        },
        answerRevealed: false,
        playerStates: { alex: { score: 0, answerHistory: {} } },
        squads: { A: ["alex", "sam"], B: ["mia", "qaplayer5"] }
      },
      squadChat: [{ sender: "sam", message: "I think it is b" }]
    });

    fireEvent.click(screen.getByRole("button", { name: /^Team/ }));

    expect(screen.getByText("I think it is b")).toBeInTheDocument();
  });
});

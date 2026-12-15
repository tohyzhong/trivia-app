import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

// Answer scores are hand calculations from the scoring rule: an answer inside the first 3 seconds
// scores 100; later, 100 * exp(-0.8 * (elapsed - 3) / (limit - 3)), rounded, with a floor of 40;
// every consecutive correct round before this one adds 10 (at most 5 rounds count).
// With a limit of 10 seconds: 4 s -> 89, 6 s -> 100 * exp(-0.8 * 3 / 7) = 71, 10 s -> 45.
const LIMIT = 10;

afterEach(() => vi.useRealTimers());

// Plays a started lobby with a frozen clock so that every elapsed time is exact.
async function clockedLobby(options) {
  const lobby = await createLobby({
    ...options,
    settings: { timePerQuestion: LIMIT, ...options.settings }
  });
  await lobby.start();
  const clock = { roundStart: new Date() };
  vi.useFakeTimers({ toFake: ["Date"] });
  const setNow = (date) => vi.setSystemTime(date);
  setNow(clock.roundStart);
  await lobby.openedAt(clock.roundStart);

  return {
    ...lobby,
    // Sets the time to `seconds` after the round opened.
    at: (seconds) =>
      setNow(new Date(clock.roundStart.getTime() + seconds * 1000)),
    // Everyone advances and the next round opens at the current time.
    async nextRound(players) {
      for (const player of players) await lobby.advance(player);
      clock.roundStart = new Date(Date.now());
    },
    state: async () => (await lobby.document()).gameState,
    async givePowerup(username, name) {
      await Lobby.collection.updateOne(
        { lobbyId: lobby.lobbyId },
        {
          $set: {
            [`gameState.playerStates.${username}.powerups.${name}`]: true
          }
        }
      );
    }
  };
}

const wrongOption = (correct) => (correct === 1 ? 2 : 1);

describe("solo classic scoring", () => {
  it("scores speed, then a streak bonus, and records a wrong answer and a skipped round", async () => {
    const lobby = await clockedLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;

    lobby.at(4);
    await lobby.submit(player, await lobby.correctOption());
    await lobby.lockAll();
    let state = (await lobby.state()).playerStates[player.username];
    expect(state).toMatchObject({
      correctScore: 89,
      streakBonus: 0,
      score: 89
    });
    expect(state.answerHistory).toEqual({ 1: "correct" });

    await lobby.nextRound([player]);
    lobby.at(0);
    await lobby.submit(player, await lobby.correctOption());
    await lobby.lockAll();
    state = (await lobby.state()).playerStates[player.username];
    // 100 for speed and 10 for one earlier correct round.
    expect(state).toMatchObject({
      correctScore: 100,
      streakBonus: 10,
      score: 199
    });

    await lobby.nextRound([player]);
    lobby.at(1);
    await lobby.submit(player, wrongOption(await lobby.correctOption()));
    await lobby.lockAll();
    state = (await lobby.state()).playerStates[player.username];
    expect(state).toMatchObject({
      correctScore: 0,
      streakBonus: 0,
      score: 199
    });
    expect(state.answerHistory).toEqual({
      1: "correct",
      2: "correct",
      3: "wrong"
    });
  });

  it("scores a round nobody answered as missing when it is revealed after the time limit", async () => {
    const lobby = await clockedLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;

    lobby.at(LIMIT + 1);
    await lobby.closeDue();
    const state = (await lobby.state()).playerStates[player.username];
    expect(state).toMatchObject({ correctScore: 0, score: 0 });
    expect(state.answerHistory).toEqual({ 1: "missing" });
  });
});

describe("versus classic scoring", () => {
  it("scores each player by their own answer time and doubles the points of Double Points", async () => {
    const lobby = await clockedLobby({ type: "versus-classic", members: 2 });
    const [a, b] = lobby.players;
    await lobby.givePowerup(b.username, "Double Points");

    lobby.at(2);
    await lobby.submit(a, await lobby.correctOption());
    lobby.at(6);
    await lobby.submit(b, await lobby.correctOption());
    await lobby.lockAll();

    const { playerStates, answerRevealed } = await lobby.state();
    expect(answerRevealed).toBe(true);
    expect(playerStates[a.username]).toMatchObject({
      correctScore: 100,
      score: 100
    });
    // 71 at 6 s, doubled.
    expect(playerStates[b.username]).toMatchObject({
      correctScore: 142,
      score: 142
    });
  });

  it("scores the time of the final answer, and sending the same option again keeps its first time", async () => {
    const lobby = await clockedLobby({ type: "versus-classic", members: 2 });
    const [a, b] = lobby.players;
    const correct = await lobby.correctOption();

    lobby.at(1);
    await lobby.submit(a, wrongOption(correct));
    lobby.at(6);
    await lobby.submit(a, correct);
    lobby.at(8);
    await lobby.submit(a, correct);
    lobby.at(9);
    await lobby.submit(b, correct);
    await lobby.lockAll();

    const { playerStates } = await lobby.state();
    // 71 at 6 s: not 100 for the first answer's 1 s, and not 57 for the repeat at 8 s.
    expect(playerStates[a.username]).toMatchObject({
      correctScore: 71,
      score: 71
    });
  });

  it("scores a player who did not answer as missing when the round is revealed", async () => {
    const lobby = await clockedLobby({ type: "versus-classic", members: 2 });
    const [a, b] = lobby.players;

    lobby.at(10);
    await lobby.submit(a, await lobby.correctOption());
    lobby.at(LIMIT + 1);
    await lobby.closeDue();

    const { playerStates } = await lobby.state();
    expect(playerStates[a.username]).toMatchObject({
      correctScore: 45,
      score: 45
    });
    expect(playerStates[b.username]).toMatchObject({
      correctScore: 0,
      score: 0
    });
    expect(playerStates[b.username].answerHistory).toEqual({ 1: "missing" });
  });
});

describe("co-op classic scoring", () => {
  it("scores the team once, by the time of the last answer, from the most voted option", async () => {
    const lobby = await clockedLobby({ type: "coop-classic", members: 3 });
    const [a, b, c] = lobby.players;
    const correct = await lobby.correctOption();

    lobby.at(1);
    await lobby.submit(a, correct);
    await lobby.submit(b, correct);
    lobby.at(4);
    await lobby.submit(c, wrongOption(correct));
    // Locking in later closes the round, but the team's time stays that of its last answer.
    lobby.at(8);
    await lobby.lockAll();

    const { team, playerStates } = await lobby.state();
    expect(team).toMatchObject({
      teamCorrectScore: 89,
      teamStreakBonus: 0,
      teamScore: 89
    });
    expect(team.teamAnswerHistory[1][0]).toBe("correct");
    expect(playerStates[a.username].answerHistory).toEqual({ 1: "correct" });
    expect(playerStates[c.username].answerHistory).toEqual({ 1: "wrong" });
    expect(playerStates[a.username].score).toBe(0);
  });

  it("scores a 2-2 tie that includes the right option as correct, and a wrong majority as wrong", async () => {
    const tie = await clockedLobby({ type: "coop-classic", members: 4 });
    const correct = await tie.correctOption();
    tie.at(0);
    for (const [i, player] of tie.players.entries()) {
      await tie.submit(player, i < 2 ? correct : wrongOption(correct));
    }
    await tie.lockAll();
    expect((await tie.state()).team.teamAnswerHistory[1][0]).toBe("correct");
    vi.useRealTimers();

    const lost = await clockedLobby({ type: "coop-classic", members: 3 });
    const right = await lost.correctOption();
    lost.at(0);
    await lost.submit(lost.players[0], right);
    await lost.submit(lost.players[1], wrongOption(right));
    await lost.submit(lost.players[2], wrongOption(right));
    await lost.lockAll();
    const { team } = await lost.state();
    expect(team.teamAnswerHistory[1][0]).toBe("wrong");
    expect(team.teamScore).toBe(0);
  });
});

describe("co-op classic scoring bonuses and missing players", () => {
  it("adds a streak bonus from the team's earlier correct rounds and doubles for Double Points", async () => {
    const lobby = await clockedLobby({ type: "coop-classic", members: 2 });
    const [a, b] = lobby.players;

    lobby.at(0);
    await lobby.submit(a, await lobby.correctOption());
    await lobby.submit(b, await lobby.correctOption());
    await lobby.lockAll();
    await lobby.nextRound([a, b]);
    await lobby.givePowerup(a.username, "Double Points");
    lobby.at(0);
    await lobby.submit(a, await lobby.correctOption());
    await lobby.submit(b, await lobby.correctOption());
    await lobby.lockAll();

    const { team } = await lobby.state();
    // Round 1: 100. Round 2: 100 doubled, plus 10 for one earlier correct round.
    expect(team).toMatchObject({
      teamCorrectScore: 200,
      teamStreakBonus: 10,
      teamScore: 310
    });
  });

  it("counts a player who never answered as missing, not as a vote, when the round is revealed", async () => {
    const lobby = await clockedLobby({ type: "coop-classic", members: 3 });
    const [a, b, c] = lobby.players;

    lobby.at(0);
    await lobby.submit(a, await lobby.correctOption());
    lobby.at(LIMIT + 1);
    await lobby.closeDue();

    const { team, playerStates } = await lobby.state();
    expect(team.teamAnswerHistory[1][0]).toBe("correct");
    expect(playerStates[b.username].answerHistory).toEqual({ 1: "missing" });
    expect(playerStates[c.username].answerHistory).toEqual({ 1: "missing" });
    // 10 s of a 10 s limit.
    expect(team.teamCorrectScore).toBe(45);
  });
});

describe("knowledge scoring", () => {
  it("scores a solo answer that equals the answer key", async () => {
    const lobby = await clockedLobby({ type: "solo-knowledge", members: 1 });
    const [player] = lobby.players;

    lobby.at(0);
    await lobby.submit(player, await lobby.correctOption());
    await lobby.lockAll();

    const state = (await lobby.state()).playerStates[player.username];
    expect(state).toMatchObject({ correctScore: 100, score: 100 });
  });

  it("scores a wrong versus answer as wrong", async () => {
    const lobby = await clockedLobby({ type: "versus-knowledge", members: 2 });
    const [a, b] = lobby.players;

    lobby.at(0);
    await lobby.submit(a, await lobby.correctOption());
    await lobby.submit(b, "Definitely not it");
    await lobby.lockAll();

    const { playerStates } = await lobby.state();
    expect(playerStates[a.username].score).toBe(100);
    expect(playerStates[b.username]).toMatchObject({ score: 0 });
    expect(playerStates[b.username].answerHistory).toEqual({ 1: "wrong" });
  });

  it("scores a co-op team by its most voted answer", async () => {
    const lobby = await clockedLobby({ type: "coop-knowledge", members: 3 });
    const [a, b, c] = lobby.players;
    const correct = await lobby.correctOption();

    lobby.at(0);
    await lobby.submit(a, correct);
    await lobby.submit(b, correct);
    await lobby.submit(c, "Something else");
    await lobby.lockAll();

    const { team } = await lobby.state();
    expect(team).toMatchObject({ teamCorrectScore: 100, teamScore: 100 });
    expect(team.teamAnswerHistory[1][1][correct]).toEqual([
      a.username,
      b.username
    ]);
  });
});

describe("knowledge answers are matched on their words", () => {
  it("scores a typed answer that differs from the key in case, spacing and punctuation", async () => {
    const lobby = await clockedLobby({ type: "solo-knowledge", members: 1 });
    const [player] = lobby.players;

    const key = await lobby.correctOption();

    lobby.at(0);
    await lobby.submit(player, `  ${key.toUpperCase().replace(" ", ",  ")}! `);
    await lobby.lockAll();

    const state = (await lobby.state()).playerStates[player.username];
    expect(state).toMatchObject({ correctScore: 100, score: 100 });
    expect(state.answerHistory).toEqual({ 1: "correct" });
  });

  it("counts differently written answers as one vote in a co-op team", async () => {
    const lobby = await clockedLobby({ type: "coop-knowledge", members: 3 });
    const [a, b, c] = lobby.players;
    const correct = await lobby.correctOption();

    lobby.at(0);
    await lobby.submit(a, correct.toLowerCase());
    await lobby.submit(b, correct.toUpperCase());
    await lobby.submit(c, "Other");
    await lobby.lockAll();

    const { team } = await lobby.state();
    expect(team.teamAnswerHistory[1][0]).toBe("correct");
    expect(team.teamCorrectScore).toBe(100);
  });
});

describe("a co-op team answer", () => {
  it("is correct when the answer key is a number, as for a year", async () => {
    const lobby = await clockedLobby({ type: "coop-knowledge", members: 2 });
    const [a, b] = lobby.players;
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question.correctOption": "1984" } }
    );

    lobby.at(0);
    await lobby.submit(a, "1984");
    await lobby.submit(b, "1984");
    await lobby.lockAll();

    const { team } = await lobby.state();
    expect(team.teamAnswerHistory[1][0]).toBe("correct");
    expect(team.teamScore).toBe(100);
  });

  it("is correct when every player picked a different option and one is the right one", async () => {
    const lobby = await clockedLobby({ type: "coop-classic", members: 3 });
    const correct = await lobby.correctOption();
    const others = [1, 2, 3, 4].filter((o) => o !== correct);

    lobby.at(0);
    await lobby.submit(lobby.players[0], correct);
    await lobby.submit(lobby.players[1], others[0]);
    await lobby.submit(lobby.players[2], others[1]);
    await lobby.lockAll();

    const { team } = await lobby.state();
    expect(team.teamAnswerHistory[1][0]).toBe("correct");
    expect(team.teamScore).toBe(100);
  });
});

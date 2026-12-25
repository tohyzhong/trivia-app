import { balanceOf } from "../game/wallet.js";
import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { closeRound, openNext } from "../game/clock.js";
import { speedScore } from "../game/rules.js";
import { LIMIT_SECONDS, settings, stateOf } from "./helpers/clockFixtures.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  givePlayersCurrency,
  playToTheLastAdvance
} from "./helpers/finishedMatch.js";

const LIMIT_MS = LIMIT_SECONDS * 1000;
const frames = () =>
  socketFake.emitted.filter(({ event }) => event === "updateState");

describe("scoring a round the clock closes", () => {
  // A co-op team with one correct answer out of two is scored at the moment the round closes.
  async function teamRound() {
    const lobby = await createLobby({
      type: "coop-classic",
      members: 2,
      settings
    });
    await lobby.start();
    await lobby.submit(lobby.players[0], await lobby.correctOption());
    return { lobby, document: await lobby.document() };
  }
  const teamScoreAfter = async (lobby, closedAt) => {
    const { document } = lobby;
    await closeRound(document, closedAt(document.gameState));
    return (await stateOf(lobby.lobby)).team.teamCorrectScore;
  };
  const ms = (date, plus) => new Date(date.getTime() + plus);

  it("scores a round closed before its deadline at the time it closed", async () => {
    const round = await teamRound();

    const score = await teamScoreAfter(round, ({ lastUpdate }) =>
      ms(lastUpdate, 10_000)
    );

    expect(score).toBe(speedScore(10_000, LIMIT_MS));
  });
});

describe("the end of the last round", () => {
  async function lastRoundClosed() {
    const lobby = await createLobby({
      type: "solo-classic",
      members: 1,
      settings
    });
    const [player] = lobby.players;
    await givePlayersCurrency(lobby);
    await playToTheLastAdvance(lobby, [player], { [player.username]: 300 });
    socketFake.reset();
    return { lobby, player };
  }

  it("tells each paid player's sockets the new balance", async () => {
    const { lobby, player } = await lastRoundClosed();

    await lobby.advance(player);

    const currency = balanceOf(
      await Profile.findOne({ username: player.username }).lean()
    );
    expect(socketFake.emitted).toContainEqual({
      room: `user:${player.username}`,
      event: "updateCurrency",
      payload: currency
    });
  });

  it("pays and announces the end once when a second caller reads the same last round", async () => {
    const { lobby } = await lastRoundClosed();
    const document = await lobby.document();

    expect((await openNext(document)).gameState.currentQuestion).toBe(0);
    const second = await openNext(document);

    expect(second).toBeNull();
    expect(
      socketFake.emitted.filter(({ event }) => event === "updateStatus")
    ).toHaveLength(1);
  });

  it("tells the room the lobby is waiting and sends the reset state with the server time", async () => {
    const { lobby, player } = await lastRoundClosed();

    await lobby.advance(player);

    expect(socketFake.emitted).toContainEqual({
      room: lobby.lobbyId,
      event: "updateStatus",
      payload: { status: "waiting" }
    });
    const reset = frames().at(-1);
    expect(reset.payload.gameState.currentQuestion).toBe(0);
    expect(reset.payload.serverNow).toBeInstanceOf(Date);
  });
});

describe("the next round", () => {
  const stale = { "Hint Boost": [1], "Add Time": true, "Double Points": true };

  // A lobby whose first round is revealed and whose marks of that round are all set to leftovers.
  async function revealed(type) {
    const lobby = await createLobby({ type, members: 2, settings });
    await lobby.start();
    for (const player of lobby.players) await lobby.answerAndLock(player);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    const leftovers = {
      "gameState.team": { teamCorrectScore: 9, teamStreakBonus: 4 }
    };
    for (const { username } of lobby.players) {
      const path = `gameState.playerStates.${username}`;
      Object.assign(leftovers, {
        [`${path}.correctScore`]: 7,
        [`${path}.streakBonus`]: 3,
        [`${path}.extraMs`]: 5000,
        [`${path}.powerups`]: stale
      });
    }
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: leftovers }
    );
    socketFake.reset();
    for (const player of lobby.players) await lobby.advance(player);
    return { lobby, state: await stateOf(lobby) };
  }

  it("starts every player from clear marks and a fresh set of power-ups", async () => {
    const { lobby, state } = await revealed("versus-classic");

    expect(state).toMatchObject({ phase: "OPEN", round: 2 });
    for (const { username } of lobby.players) {
      expect(state.playerStates[username]).toMatchObject({
        correctScore: 0,
        streakBonus: 0,
        ready: false,
        extraMs: 0,
        powerups: {
          "Hint Boost": [],
          "Add Time": false,
          "Double Points": false
        }
      });
    }
    expect(state).toMatchObject({ answers: {}, locked: {} });
  });

  it("sends the opened round to the room with the server time", async () => {
    const { lobby } = await revealed("versus-classic");

    const opened = frames().at(-1);
    expect(opened.room).toBe(lobby.lobbyId);
    expect(opened.payload.gameState).toMatchObject({
      currentQuestion: 2,
      answerRevealed: false
    });
    expect(opened.payload.serverNow).toBeInstanceOf(Date);
  });

  it("clears the team's round scores in a co-op lobby", async () => {
    const { state } = await revealed("coop-classic");

    expect(state.team).toMatchObject({
      teamCorrectScore: 0,
      teamStreakBonus: 0
    });
  });

  it("writes no team scores for a lobby without a team", async () => {
    const { state } = await revealed("versus-classic");

    expect(state.team).toEqual({ teamCorrectScore: 9, teamStreakBonus: 4 });
  });
});

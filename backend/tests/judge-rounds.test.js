import { APIError } from "@typesafe-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { closeRound } from "../game/clock.js";
import { writeLobby } from "../game/transition.js";
import Lobby from "../models/Lobby.js";
import { fakeClient, useJev } from "./helpers/jevFake.js";
import { says, stored } from "./helpers/judgeLobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

useJev();

// An open knowledge round about Bad Luck Brian in which each player has typed one of `typed`,
// all of them one second after the round opened.
async function openRound(typed, { type = "versus-knowledge", settings } = {}) {
  const lobby = await createLobby({ type, members: typed.length, settings });
  await lobby.start();
  const { lobbyId } = lobby;
  await Lobby.collection.updateOne(
    { lobbyId },
    { $set: { "gameState.question.correctOption": "Bad Luck Brian" } }
  );
  for (const [i, player] of lobby.players.entries())
    await lobby.submit(player, typed[i]);
  const { lastUpdate } = (await lobby.document()).gameState;
  const at = new Date(lastUpdate.getTime() + 1000);
  await Lobby.collection.updateOne(
    { lobbyId },
    {
      $set: Object.fromEntries(
        lobby.players.map((p) => [`gameState.answers.${p.username}.at`, at])
      )
    }
  );
  return lobby;
}

// Closes the open round and returns the game state it left.
async function close(lobby) {
  await closeRound(await lobby.document());
  return (await lobby.document()).gameState;
}

// Each player's mark, score, coin score and near flag, in the order they joined.
const results = ({ players }, gameState) =>
  players.map(({ username }) => {
    const { answerHistory, score, coinScore } =
      gameState.playerStates[username];
    return {
      mark: answerHistory[1],
      score,
      coinScore,
      near: gameState.answers[username].near
    };
  });

const PAIR = ["Bad Luck Brian", "bad luck brain"];

describe("a round closed with the judge", () => {
  it.each([
    ["true", { mark: "correct", score: 100, near: false }],
    ["false", { mark: "wrong", score: 0, near: true }]
  ])("switched on %s scores a near miss as %o", async (on, expected) => {
    fakeClient();
    vi.stubEnv("JEV_ENABLED", on);
    const lobby = await openRound(PAIR);

    const gameState = await close(lobby);

    expect(results(lobby, gameState)).toEqual([
      { mark: "correct", score: 100, near: false },
      expected
    ]);
    expect(await stored()).toHaveLength(on === "true" ? 1 : 0);
  });

  // Both answered inside the reading window: 800 paid points, and 100 each for the tied ranks.
  it.each([
    [
      "true",
      [
        { mark: "correct", score: 900, coinScore: 800, near: false },
        { mark: "correct", score: 900, coinScore: 800, near: false }
      ]
    ],
    [
      "false",
      [
        { mark: "correct", score: 800, coinScore: 800, near: false },
        { mark: "wrong", score: 0, coinScore: 0, near: true }
      ]
    ]
  ])(
    "switched on %s pays an accepted answer in Quick Draw as a correct one",
    async (on, expected) => {
      fakeClient();
      vi.stubEnv("JEV_ENABLED", on);
      const lobby = await openRound(PAIR, {
        settings: { ruleset: "quickdraw" }
      });

      const gameState = await close(lobby);

      expect(results(lobby, gameState)).toEqual(expected);
    }
  );

  it.each([
    ["true", "correct", 100],
    ["false", "wrong", 0]
  ])(
    "switched on %s marks a co-op team on an accepted spelling %s",
    async (on, mark, points) => {
      fakeClient();
      vi.stubEnv("JEV_ENABLED", on);
      const lobby = await openRound(["bad luck brain", "bad luck brain"], {
        type: "coop-knowledge"
      });

      const { team } = await close(lobby);

      expect(team.teamCorrectScore).toBe(points);
      expect(team.teamAnswerHistory[1][0]).toBe(mark);
    }
  );

  it("asks once when two closes of the lobby run at once", async () => {
    const client = fakeClient();
    const lobby = await openRound(PAIR);
    const document = await lobby.document();

    const closed = await Promise.all([
      closeRound(document),
      closeRound(document)
    ]);

    expect(closed.filter(Boolean)).toHaveLength(1);
    expect(client.calls).toHaveLength(1);
  });

  it("is scored by the stored verdict when a close that lost a race is run again", async () => {
    fakeClient();
    const lobby = await openRound(PAIR);
    const stale = await lobby.document();
    await writeLobby(
      { lobbyId: lobby.lobbyId },
      { $set: { lastActivity: new Date() } }
    );
    expect(await closeRound(stale)).toBeNull();
    const again = fakeClient(says(0.1));

    const gameState = await close(lobby);

    expect(results(lobby, gameState)[1].mark).toBe("correct");
    expect(again.calls).toHaveLength(0);
  });
});

describe("the reveal after a judge that takes its whole limit", () => {
  // 2 s of waiting for the judge, then the 10 s intermission, less the timer's own slack.
  const FULL = 11_900;
  const silent = () => new Promise(() => {});

  it("lasts the whole intermission", async () => {
    fakeClient(silent);
    const lobby = await openRound(PAIR);
    const document = await lobby.document();
    const started = new Date();

    const closed = await closeRound(document, started);

    expect(closed.gameState.intermissionEnd - started).toBeGreaterThanOrEqual(
      FULL
    );
    expect(results(lobby, closed.gameState)).toEqual([
      { mark: "correct", score: 100, near: false },
      { mark: "wrong", score: 0, near: true }
    ]);
  });

  it("lasts it too when the close that waited lost its write and ran again", async () => {
    fakeClient(silent);
    const lobby = await openRound(PAIR);
    const stale = await lobby.document();
    await writeLobby(
      { lobbyId: lobby.lobbyId },
      { $set: { lastActivity: new Date() } }
    );
    // The server's clock keeps one start time across its attempts.
    const started = new Date();
    expect(await closeRound(stale, started)).toBeNull();

    const closed = await closeRound(await lobby.document(), started);

    expect(closed.gameState.intermissionEnd - started).toBeGreaterThanOrEqual(
      FULL
    );
  });
});

describe("a service that answers with an error", () => {
  it.each([429, 500])(
    "leaves the round scored as typed on a %i, and stores nothing",
    async (status) => {
      fakeClient(async () => {
        throw APIError.fromResponse(status, undefined, new Headers());
      });
      const lobby = await openRound(PAIR);

      const gameState = await close(lobby);

      expect(results(lobby, gameState)).toEqual([
        { mark: "correct", score: 100, near: false },
        { mark: "wrong", score: 0, near: true }
      ]);
      expect(await stored()).toEqual([]);
    }
  );
});

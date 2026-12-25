import { afterEach, describe, expect, it, vi } from "vitest";
import Profile from "../models/Profile.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { concurrently } from "./helpers/concurrently.js";
import { interleave } from "./helpers/interleave.js";
import { socketFake } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import {
  BASE_CURRENCY,
  ROUNDS,
  givePlayersCurrency,
  playToTheLastAdvance,
  profileOf
} from "./helpers/finishedMatch.js";

afterEach(() => vi.restoreAllMocks());

async function versusMatch(scores = [250, 90]) {
  const lobby = await createLobby({ type: "versus-classic", members: 2 });
  const [host, guest] = lobby.players;
  await givePlayersCurrency(lobby);
  await playToTheLastAdvance(lobby, lobby.players, {
    [host.username]: scores[0],
    [guest.username]: scores[1]
  });
  return { lobby, host, guest };
}

describe("settling a finished match", () => {
  it("pays each player once when finishing requests arrive together", async () => {
    const { lobby, host, guest } = await versusMatch();
    await lobby.advance(host);

    // Each request names the round, as the web client does: one that arrives after the match is
    // settled is then answered as done, whatever the order the server takes them in.
    const results = await concurrently(10, () =>
      lobby.advance(guest, { round: ROUNDS })
    );

    expect(results.every((res) => res.status === 200)).toBe(true);
    const winner = await profileOf(host);
    const loser = await profileOf(guest);
    expect(winner.coins).toEqual({ earned: 2, bought: BASE_CURRENCY });
    expect(winner.matchHistory).toHaveLength(1);
    expect(loser.coins).toEqual({ earned: 0, bought: BASE_CURRENCY });
    expect(loser.matchHistory).toHaveLength(1);
    expect(winner.leaderboardStats.classic.versus.overall).toMatchObject({
      total: ROUNDS,
      score: 250,
      totalMatches: 1,
      wonMatches: 1
    });
  });

  describe("a finishing request that reads the lobby after another settled and reset the match", () => {
    async function settleBeforeTheRead(body) {
      const { lobby, host, guest } = await versusMatch();
      await lobby.advance(host);
      interleave("findOne", {
        matches: (filter) => filter.lobbyId === lobby.lobbyId,
        during: () => lobby.advance(guest, { round: ROUNDS })
      });
      const late = await lobby.advance(guest, body);
      return {
        late,
        winner: await profileOf(host),
        loser: await profileOf(guest)
      };
    }

    it("is refused when it names no round, and each player is paid once", async () => {
      const { late, winner, loser } = await settleBeforeTheRead(undefined);

      expect(late.status).toBe(409);
      expect(late.body.message).toBe("The lobby is not in a match.");
      // Score coins alone: the match XP stays under a first level-up, which would add coins.
      expect(winner.coins).toEqual({ earned: 2, bought: BASE_CURRENCY });
      expect(winner.matchHistory).toHaveLength(1);
      expect(loser.coins).toEqual({ earned: 0, bought: BASE_CURRENCY });
      expect(loser.matchHistory).toHaveLength(1);
    });

    it("is answered as done when it names the round, and each player is paid once", async () => {
      const { late, winner, loser } = await settleBeforeTheRead({
        round: ROUNDS
      });

      expect(late.status).toBe(200);
      // Score coins alone: the match XP stays under a first level-up, which would add coins.
      expect(winner.coins).toEqual({ earned: 2, bought: BASE_CURRENCY });
      expect(winner.matchHistory).toHaveLength(1);
      expect(loser.coins).toEqual({ earned: 0, bought: BASE_CURRENCY });
      expect(loser.matchHistory).toHaveLength(1);
    });
  });

  it("pays only the remaining player when a settlement is run again after a crash", async () => {
    const { lobby, host, guest } = await versusMatch();
    await lobby.advance(host);
    const credit = Profile.collection.findOneAndUpdate.bind(Profile.collection);
    let calls = 0;
    vi.spyOn(Profile.collection, "findOneAndUpdate").mockImplementation(
      (...args) => {
        calls += 1;
        if (calls === 2) return Promise.reject(new Error("process crashed"));
        return credit(...args);
      }
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const crashed = await lobby.advance(guest);
    expect(crashed.status).toBe(500);
    expect((await profileOf(host)).matchHistory).toHaveLength(1);
    expect((await profileOf(guest)).matchHistory).toHaveLength(0);

    const retried = await lobby.advance(guest);

    expect(retried.status).toBe(200);
    const winner = await profileOf(host);
    expect(winner.coins).toEqual({ earned: 2, bought: BASE_CURRENCY });
    expect(winner.matchHistory).toHaveLength(1);
    expect((await profileOf(guest)).matchHistory).toHaveLength(1);
    expect((await lobby.document()).status).toBe("waiting");
  });
});

describe("settling a match by its roster", () => {
  it("pays a player who left after the start by the roster", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [host, guest] = lobby.players;
    await givePlayersCurrency(lobby);
    await playToTheLastAdvance(lobby, [host], { [host.username]: 250 }, () =>
      request
        .post(`/api/lobby/leave/${lobby.lobbyId}`)
        .set("Cookie", guest.cookie)
        .send({})
    );

    expect((await lobby.advance(host)).status).toBe(200);

    const leaver = await profileOf(guest);
    expect(leaver.matchHistory).toHaveLength(1);
    expect(leaver.matchHistory[0]).toMatchObject({
      state: "2nd",
      color: "lose"
    });
    expect(leaver.leaderboardStats.classic.versus.overall).toMatchObject({
      total: ROUNDS,
      correct: 0,
      totalMatches: 1,
      wonMatches: 0
    });
    expect((await profileOf(host)).coins).toEqual({
      earned: 2,
      bought: BASE_CURRENCY
    });
  });

  it("pays again for a second match in the same lobby", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;
    await givePlayersCurrency(lobby);
    for (let match = 1; match <= 2; match++) {
      await playToTheLastAdvance(lobby, [player], { [player.username]: 300 });
      expect((await lobby.advance(player)).status).toBe(200);
      await lobby.readyAll();
    }

    const profile = await profileOf(player);
    expect(profile.coins).toEqual({ earned: 6, bought: BASE_CURRENCY });
    expect(profile.matchHistory).toHaveLength(2);
  });

  it("keeps the roster and start time private to the server", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await lobby.start();

    const stored = (await lobby.document()).gameState;
    expect(stored.roster).toEqual(lobby.players.map((p) => p.username));
    expect(stored.startedAt).toBeInstanceOf(Date);
    const frames = socketFake.emitted.filter((e) => e.event === "updateState");
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(frame.payload.gameState).not.toHaveProperty("roster");
      expect(frame.payload.gameState).not.toHaveProperty("startedAt");
    }
  });
});

describe("recording leaderboard stats", () => {
  it("writes a knowledge match to the one lower-case overall bucket", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    const [player] = lobby.players;
    await playToTheLastAdvance(lobby, [player], {});
    await lobby.advance(player);

    const { solo, overall } = (await profileOf(player)).leaderboardStats
      .knowledge;
    expect(Object.keys(solo)).toEqual(["overall"]);
    expect(Object.keys(overall)).toEqual(["overall"]);
    expect(solo.overall).toMatchObject({ correct: 3, total: 3 });
  });
});

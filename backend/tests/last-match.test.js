import { describe, expect, it } from "vitest";
import { closeRound, openNext } from "../game/clock.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

// Three versus players over three questions: the first is always right, the second is wrong in
// round 2, the third does not answer round 1.
const ANSWERS = [
  ["right", "right", "right"],
  ["right", "wrong", "right"],
  ["none", "right", "right"]
];
// Every right answer is immediate, so worth 100, plus 10 for each right round in a row before it;
// one coin per whole 100 points (coinsFor, game/rules.js).
// XP of the day's first match: 20 x 3 / 10 for finishing, 5 per correct answer, plus 50.
const xpOf = (gained) => ({
  gained,
  level: 1,
  xp: gained,
  xpToNext: 100,
  prestige: 0,
  levelUps: [],
  levelCoins: 0
});
const RESULTS = [
  {
    score: 100 + 110 + 120,
    accuracy: { correct: 3, played: 3 },
    bestStreak: 3,
    coins: 3,
    rounds: ["right", "right", "right"],
    xp: xpOf(71)
  },
  {
    score: 100 + 0 + 100,
    accuracy: { correct: 2, played: 3 },
    bestStreak: 1,
    coins: 2,
    rounds: ["right", "wrong", "right"],
    xp: xpOf(66)
  },
  {
    score: 0 + 100 + 110,
    accuracy: { correct: 2, played: 3 },
    bestStreak: 2,
    coins: 2,
    rounds: ["none", "right", "right"],
    xp: xpOf(66)
  }
];

async function viewOf(lobby, player) {
  const res = await request
    .post(`/api/lobby/connect/${lobby.lobbyId}`)
    .set("Cookie", player.cookie);
  return res.body.lobbyDetails;
}

const readyOf = ({ players }) => Object.values(players).map((p) => p.ready);

async function answerAndClose(lobby, round) {
  const correct = await lobby.correctOption();
  const option = { right: correct, wrong: (correct % 4) + 1 };
  for (const [i, player] of lobby.players.entries()) {
    const answer = ANSWERS[i][round];
    if (answer !== "none") await lobby.submit(player, option[answer]);
  }
  // The round opens "now", after the answers, so each of them counts as immediate.
  await lobby.openedSecondsAgo(0);
  await closeRound(await lobby.document());
}

async function playRound(lobby, round) {
  await answerAndClose(lobby, round);
  for (const player of lobby.players) await lobby.advance(player);
}

const flaggedIn = (lastMatch) =>
  Object.keys(lastMatch).filter((name) => lastMatch[name].left);
const namesOf = (...players) => players.map((p) => p.username).sort();

const WAYS_OUT = [
  ["leaves", (lobby, player) => lobby.leave(player)],
  [
    "is kicked",
    (lobby, player) =>
      request
        .post(`/api/lobby/kick/${lobby.lobbyId}`)
        .set("Cookie", lobby.host.cookie)
        .send({ usernameToKick: player.username })
  ]
];

async function finishedMatch() {
  const lobby = await createLobby({ type: "versus-classic", members: 3 });
  await lobby.start();
  for (let round = 0; round < 3; round++) await playRound(lobby, round);
  const byPlayer = Object.fromEntries(
    lobby.players.map(({ username }, i) => [username, RESULTS[i]])
  );
  return { lobby, byPlayer };
}

describe("the result of the last match", () => {
  it("is absent from a lobby that has played no match", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });

    const view = await viewOf(lobby, lobby.host);

    expect(view.gameState).not.toHaveProperty("lastMatch");
  });

  it("is carried by the waiting lobby, with every player no longer ready", async () => {
    const { lobby, byPlayer } = await finishedMatch();

    const view = await viewOf(lobby, lobby.host);

    expect(view.status).toBe("waiting");
    expect(view.gameState.lastMatch).toEqual(byPlayer);
    expect(readyOf(view)).toEqual([false, false, false]);
  });

  it("is told to the room with the reset ready marks", async () => {
    const { byPlayer } = await finishedMatch();

    const last = (name) =>
      socketFake.emitted.filter(({ event }) => event === name).at(-1).payload;

    expect(last("updateState").gameState.lastMatch).toEqual(byPlayer);
    expect(readyOf(last("updateUsers"))).toEqual([false, false, false]);
  });

  // The waiting lobby is shown on the change of status, so the results have to be there by then.
  it("is told to the room before the lobby is said to be waiting", async () => {
    const { lobby } = await finishedMatch();

    const sent = socketFake.emitted.filter(
      ({ room }) => room === lobby.lobbyId
    );
    const results = sent.findIndex(
      ({ payload }) => payload.gameState?.lastMatch
    );

    expect(sent.slice(results, results + 3).map(({ event }) => event)).toEqual([
      "updateState",
      "updateUsers",
      "updateStatus"
    ]);
  });

  it("is cleared when the next match starts", async () => {
    const { lobby } = await finishedMatch();
    await lobby.readyAll();

    await lobby.start();

    const view = await viewOf(lobby, lobby.host);
    expect(view.status).toBe("in-progress");
    expect(view.gameState).not.toHaveProperty("lastMatch");
    expect((await lobby.document()).gameState).not.toHaveProperty("lastMatch");
  });

  const lastMatchSeenBy = async (lobby, player) =>
    (await viewOf(lobby, player)).gameState.lastMatch;

  async function join(lobby, player) {
    await request
      .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
      .set("Cookie", player.cookie);
    await request
      .post(`/api/lobby/approve/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie)
      .send({ usernameToApprove: player.username });
  }

  it.each(WAYS_OUT)(
    "keeps the row of a player who %s, flagged until the next match",
    async (_, goes) => {
      const { lobby, byPlayer } = await finishedMatch();
      const leaver = lobby.players[1];
      const flagged = {
        ...byPlayer,
        [leaver.username]: { ...byPlayer[leaver.username], left: true }
      };

      await goes(lobby, leaver);

      // the room is told at once, by either way out
      const told = socketFake.emitted
        .filter(
          ({ event, room }) => event === "updateState" && room === lobby.lobbyId
        )
        .at(-1);
      expect(told.payload.gameState.lastMatch).toEqual(flagged);
      expect(await lastMatchSeenBy(lobby, lobby.host)).toEqual(flagged);

      await join(lobby, leaver);

      expect(await lastMatchSeenBy(lobby, leaver)).toEqual(flagged);

      await lobby.readyAll();
      await lobby.start();

      expect((await lobby.document()).gameState).not.toHaveProperty(
        "lastMatch"
      );
    }
  );

  it("flags a host who leaves, and passes the lobby on", async () => {
    const { lobby, byPlayer } = await finishedMatch();
    const [host, heir] = lobby.players;

    await lobby.leave(host);

    const view = await viewOf(lobby, heir);
    expect(view.host).not.toBe(host.username);
    expect(view.gameState.lastMatch[host.username]).toEqual({
      ...byPlayer[host.username],
      left: true
    });
  });

  it("flags a player who left during the match, and nobody who stayed", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 3 });
    const [host, leaver, stayer] = lobby.players;
    await lobby.start();
    await playRound(lobby, 0);
    await lobby.leave(leaver);
    for (const round of [1, 2]) await playRound(lobby, round);

    const lastMatch = await lastMatchSeenBy(lobby, host);

    expect(Object.keys(lastMatch).sort()).toEqual(
      namesOf(host, leaver, stayer)
    );
    expect(flaggedIn(lastMatch)).toEqual([leaver.username]);
  });

  it("flags a player who leaves while the results are being written", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 3 });
    const [host, leaver] = lobby.players;
    await lobby.start();
    for (const round of [0, 1]) await playRound(lobby, round);
    await answerAndClose(lobby, 2);
    const beforeTheyLeft = await lobby.document();
    await lobby.leave(leaver);

    await openNext(beforeTheyLeft);

    const lastMatch = await lastMatchSeenBy(lobby, host);
    expect(flaggedIn(lastMatch)).toEqual([leaver.username]);
  });

  it("gets no entry from a player who was not in the match and leaves", async () => {
    const { lobby, byPlayer } = await finishedMatch();
    const { username } = await createUser();
    const cookie = await loginAs(request, { username });
    await join(lobby, { username, cookie });

    await lobby.leave({ username, cookie });

    expect(await lastMatchSeenBy(lobby, lobby.host)).toEqual(byPlayer);
  });

  it.each([
    ["has played no match", false],
    ["is in a match", true]
  ])(
    "stays absent when a player leaves a lobby that %s",
    async (_, started) => {
      const lobby = await createLobby({ type: "versus-classic", members: 3 });
      if (started) await lobby.start();

      await lobby.leave(lobby.players[1]);

      expect((await lobby.document()).gameState).not.toHaveProperty(
        "lastMatch"
      );
    }
  );
});

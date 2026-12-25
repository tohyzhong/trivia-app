// Guessing the hidden meme: what counts, what it scores and what the others can read.
import { describe, expect, it } from "vitest";
import { publicGameState } from "../game/publicState.js";
import Profile from "../models/Profile.js";
import { socketFake } from "./helpers/fakes.js";
import { fakeClient, useJev } from "./helpers/jevFake.js";
import { request } from "./helpers/testApp.js";
import {
  MEMES,
  ask,
  fillLog,
  gameState,
  guess,
  hidden,
  judgeSays,
  nextRound,
  startedMatch,
  timeOut
} from "./helpers/twentyqMatch.js";

useJev();

const shown = async (lobby) => publicGameState(await lobby.document());
const stateOf = (state, player) => state.playerStates[player.username];
const name = async (lobby) => (await hidden(lobby)).name;

describe("a guess", () => {
  it.each([
    ["the name in small letters", (meme) => meme.name.toLowerCase()],
    ["an alias", (meme) => meme.aliases[0].toUpperCase()]
  ])("is right as %s", async (_case, typed) => {
    const lobby = await startedMatch();

    const res = await guess(lobby, lobby.host, typed(await hidden(lobby)));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ correct: true });
  });

  it.each([
    [0, 200],
    [8, 160],
    [20, 100]
  ])("after %d questions scores %d", async (used, score) => {
    const lobby = await startedMatch();
    await fillLog(lobby, used);

    await guess(lobby, lobby.host, await name(lobby));
    const state = await timeOut(lobby);

    expect(stateOf(state, lobby.host)).toMatchObject({
      score,
      correctScore: score,
      streakBonus: 0
    });
    expect(state.twentyq.solved[lobby.host.username]).toEqual({
      left: 20 - used
    });
  });

  it("that is wrong scores nothing, and a round nobody solves pays nobody", async () => {
    const lobby = await startedMatch();

    const res = await guess(lobby, lobby.host, "Nyan Cat");
    const state = await timeOut(lobby);

    expect(res.body).toEqual({
      correct: false,
      guessesLeft: 2,
      ownSelection: expect.objectContaining({ guesses: ["Nyan Cat"] })
    });
    expect(lobby.players.map((p) => stateOf(state, p).score)).toEqual([0, 0]);
  });

  it("is refused after three wrong ones while the round is open", async () => {
    const lobby = await startedMatch();
    for (const typed of ["One", "Two", "Three"])
      await guess(lobby, lobby.host, typed);

    const res = await guess(lobby, lobby.host, await name(lobby));

    expect(res.status).toBe(409);
    expect((await gameState(lobby)).phase).toBe("OPEN");
  });

  it("is refused after the right one", async () => {
    const lobby = await startedMatch();
    await guess(lobby, lobby.host, await name(lobby));

    const res = await guess(lobby, lobby.host, "Again");

    expect(res.status).toBe(409);
    expect((await gameState(lobby)).phase).toBe("OPEN");
  });

  it("is not taken by the answer route", async () => {
    const lobby = await startedMatch();

    const res = await lobby.submit(lobby.host, await name(lobby));

    expect(res.status).toBe(409);
    expect((await gameState(lobby)).answers).toEqual({});
  });

  it("is taken as typed, never as part of the database write", async () => {
    const lobby = await startedMatch();

    await guess(lobby, lobby.host, "$gameState.question.correctOption");

    expect(
      (await gameState(lobby)).twentyq.guesses[lobby.host.username]
    ).toEqual(["$gameState.question.correctOption"]);
  });
});

describe("the end of a round", () => {
  it("comes early once every player has solved or used three guesses", async () => {
    const lobby = await startedMatch();
    const [host, other] = lobby.players;
    await guess(lobby, host, await name(lobby));
    for (const typed of ["One", "Two"]) await guess(lobby, other, typed);
    expect((await gameState(lobby)).phase).toBe("OPEN");

    await guess(lobby, other, "Three");

    expect((await gameState(lobby)).phase).toBe("CLOSED");
  });

  it("cannot be held off by a solver who unlocks", async () => {
    const lobby = await startedMatch();
    const [host, other] = lobby.players;
    await guess(lobby, host, await name(lobby));

    const unlock = await lobby.lock(host, { locked: false });
    for (const typed of ["One", "Two", "Three"])
      await guess(lobby, other, typed);

    expect(unlock.status).toBe(409);
    expect((await gameState(lobby)).phase).toBe("CLOSED");
  });
});

describe("another player's guess", () => {
  it("is read nowhere before the reveal, and everywhere after", async () => {
    const lobby = await startedMatch();
    const [host, other] = lobby.players;
    const meme = await hidden(lobby);
    await guess(lobby, host, "Nyan Cat");
    await guess(lobby, host, meme.name);

    const mine = await lobby.document();
    const connect = (player) =>
      request
        .post(`/api/lobby/connect/${lobby.lobbyId}`)
        .set("Cookie", player.cookie);
    const [theirs, own] = [await connect(other), await connect(host)];
    const sent = JSON.stringify([publicGameState(mine), theirs.body]);

    expect(sent).not.toContain("Nyan Cat");
    expect(sent).not.toContain(meme.name);
    expect(sent).not.toContain(meme.description);
    expect(own.body.lobbyDetails.gameState.ownSelection.guesses).toEqual([
      "Nyan Cat",
      meme.name
    ]);
    expect(publicGameState(mine).twentyq).toEqual({
      asked: [{ by: host.username, text: null, answer: "guess" }],
      left: 19,
      share: 10,
      askCounts: {},
      guessCounts: { [host.username]: 2 },
      solved: { [host.username]: { left: 19 } }
    });

    await timeOut(lobby);
    const after = await shown(lobby);
    expect(after.question.correctOption).toBe(meme.name);
    expect(after.twentyq.guesses).toEqual({
      [host.username]: ["Nyan Cat", meme.name]
    });
    expect(JSON.stringify(after)).not.toContain(meme.description);
  });
});

describe("what the server pushes", () => {
  it("holds no one else's guess, no meme and none of the judge's words", async () => {
    fakeClient(async () => ({
      answers: {
        holds: { type: "noul", noul: 0.9, explanation: "A frowning secret." }
      }
    }));
    const lobby = await startedMatch();
    const { host } = lobby;
    const meme = await hidden(lobby);
    socketFake.emitted.length = 0;

    await ask(lobby, host, "Is it an animal?");
    await guess(lobby, host, "Nyan Cat");
    await guess(lobby, host, meme.name);

    const own = `user:${host.username}`;
    const others = socketFake.emitted.filter((frame) => frame.room !== own);
    expect(others.map((frame) => frame.event)).toContain("updateState");
    const sent = JSON.stringify(others);
    for (const secret of [
      "Nyan Cat",
      meme.name,
      ...meme.aliases,
      meme.description,
      "A frowning secret."
    ])
      expect(sent).not.toContain(secret);
    const mine = socketFake.emitted.filter(
      (frame) => frame.room === own && frame.event === "ownSelection"
    );
    expect(mine.at(-1).payload.guesses).toEqual(["Nyan Cat", meme.name]);
  });
});

describe("two accounts of one person", () => {
  it("earn at most 200 each a round, from one shared pool", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    const [first, second] = lobby.players;
    // The first account spends its guesses finding the meme; the second takes the answer.
    const meme = await name(lobby);
    for (const typed of ["One", "Two", meme]) await guess(lobby, first, typed);
    await guess(lobby, second, meme);
    // The first account's two wrong guesses spend two of the round's questions before it solves.
    const state = (await gameState(lobby)).playerStates;

    expect(state[first.username].score).toBe(190);
    expect(state[second.username].score).toBe(190);
  });

  it("share the 20 questions", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    const [first, second] = lobby.players;
    await fillLog(lobby, 19);

    await ask(lobby, first, "Is it an animal?");
    const res = await ask(lobby, second, "Is it a film?");

    expect(res.status).toBe(409);
  });
});

describe("a finished match", () => {
  it("marks each round, pays coins and writes no leaderboard counter", async () => {
    judgeSays(0.9);
    const more = ["Doge", "Pepe"].map((n) => ({
      ...MEMES[0],
      name: n,
      aliases: []
    }));
    const memes = [...MEMES, ...more];
    const lobby = await startedMatch({ memes });
    const [host, other] = lobby.players;
    const profile = () => Profile.findOne({ username: host.username }).lean();
    const balanceOf = (doc) =>
      (doc?.coins?.earned ?? 0) +
      (doc?.coins?.bought ?? 0) +
      (doc?.currency ?? 0);
    const before = await profile();

    // Three rounds solved with 20 left, one only asked in, one left alone by the host.
    for (let round = 1; round <= 5; round++) {
      if (round <= 3) await guess(lobby, host, await name(lobby));
      if (round === 4) await ask(lobby, host, "Is it an animal?");
      await guess(lobby, other, "Nyan Cat");
      await timeOut(lobby);
      await nextRound(lobby);
    }

    const { lastMatch, phase, twentyq } = await gameState(lobby);
    expect(phase).toBe("LOBBY");
    expect(twentyq).toBeUndefined();
    expect(lastMatch[host.username]).toMatchObject({ score: 600, coins: 6 });
    expect(lastMatch[other.username]).toMatchObject({ score: 0, coins: 0 });
    const after = await profile();
    expect(balanceOf(after) - balanceOf(before)).toBe(6);
    expect(after.leaderboardStats).toEqual(before.leaderboardStats ?? {});
    expect(after.matchHistory.at(-1).answerHistory).toEqual({
      1: "correct",
      2: "correct",
      3: "correct",
      4: "wrong",
      5: "missing"
    });
  });
});

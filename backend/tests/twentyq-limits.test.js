// What a round's slots and the stored answers survive, and how the shared pool stands today.
import { beforeAll, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import TwentyQAnswer from "../models/TwentyQAnswer.js";
import TwentyQMeme from "../models/TwentyQMeme.js";
import { publicGameState } from "../game/publicState.js";
import { interleave } from "./helpers/interleave.js";
import { concurrently } from "./helpers/concurrently.js";
import { useJev } from "./helpers/jevFake.js";
import { fairShare } from "../game/twentyq.js";
import { added, as, change } from "./helpers/twentyqMemes.js";
import { fixtures } from "./helpers/users.js";
import {
  MEMES,
  ask,
  fillLog,
  gameState,
  guess,
  hidden,
  judgeSays,
  memeLobby,
  nextRound,
  seedMemes,
  startedMatch,
  timeOut
} from "./helpers/twentyqMatch.js";

useJev();
beforeAll(async () => {
  await TwentyQMeme.init();
  await TwentyQAnswer.init();
});

const asked = async (lobby) => (await gameState(lobby)).twentyq.asked;
const storedFor = (meme) => TwentyQAnswer.countDocuments({ meme });

describe("the share of the pool", () => {
  it.each([
    [1, 20],
    [2, 10],
    [3, 6],
    [7, 3],
    [8, 3]
  ])("is %i questions for %i players", (players, share) => {
    expect(fairShare(players)).toBe(share);
  });
});
const remove = (id, stamp = 0) =>
  as(fixtures.admin, "delete", `/${id}`).send({ __v: stamp });
const store = (meme) =>
  TwentyQAnswer.create({
    meme,
    norm: "is it an animal",
    stamp: 0,
    answer: "yes"
  });

describe("the stored answers of a meme staff change", () => {
  it.each([
    ["saved", (meme) => change(meme, { name: "Tardar" })],
    ["deleted", (meme) => remove(meme._id)]
  ])("are gone once it is %s, another meme's kept", async (_case, write) => {
    const meme = await added();
    await store(meme._id);
    const other = await added({ name: "Keyboard Cat", aliases: [] });
    await store(other._id);

    expect((await write(meme)).status).toBe(200);

    expect(await storedFor(meme._id)).toBe(0);
    expect(await storedFor(other._id)).toBe(1);
  });

  it.each([
    ["save", (meme) => change(meme, { __v: 7 })],
    ["delete", (meme) => remove(meme._id, 7)]
  ])("stay when a %s is refused", async (_case, write) => {
    const meme = await added();
    await store(meme._id);

    expect((await write(meme)).status).toBe(409);

    expect(await storedFor(meme._id)).toBe(1);
  });

  it("are not made again by a match still playing a deleted meme", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    const { _id } = await hidden(lobby);
    await remove(_id);

    const res = await ask(lobby, lobby.host, "Is it an animal?");

    expect(res.body).toEqual({ answer: "yes" });
    expect(await storedFor(_id)).toBe(0);
  });
});

describe("a question that only looks different", () => {
  it.each([
    ["a zero-width space", "Is it a cat?\u200b"],
    ["a fullwidth question mark", "Is it a cat\uff1f"],
    ["a fullwidth letter", "\uff29s it a cat?"],
    ["a soft hyphen", "Is it a c\u00adat?"]
  ])("with %s takes no new slot and no new call", async (_case, again) => {
    const judge = judgeSays(0.9);
    const lobby = await startedMatch();
    await ask(lobby, lobby.host, "Is it a cat?");

    const res = await ask(lobby, lobby.host, again);

    expect(res.body).toEqual({ answer: "yes" });
    expect(judge.calls).toHaveLength(1);
    expect(await asked(lobby)).toHaveLength(1);
  });
});

// A slot reserved by a server that stopped before the answer was written.
const leftPending = (lobby, by, ageMs) =>
  Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    {
      $set: {
        "gameState.twentyq.asked": [
          {
            by,
            text: "Is it old?",
            norm: "is it old",
            answer: null,
            at: new Date(Date.now() - ageMs)
          }
        ]
      }
    }
  );

describe("a question never answered", () => {
  it.each([
    ["its asker", 0, "Is it an animal?"],
    ["someone asking the same", 1, "Is it old?"]
  ])("is dropped after a while for %s", async (_case, player, text) => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    await leftPending(lobby, lobby.host.username, 60_000);

    const res = await ask(lobby, lobby.players[player], text);

    expect(res.status).toBe(200);
    expect((await asked(lobby)).map((q) => q.text)).toEqual([text]);
  });

  it("uses up no question of the one who solves", async () => {
    const lobby = await startedMatch();
    await leftPending(lobby, lobby.host.username, 60_000);

    await guess(lobby, lobby.host, (await hidden(lobby)).name);

    expect((await gameState(lobby)).twentyq.solved).toEqual({
      [lobby.host.username]: { left: 20 }
    });
  });

  it("still holds its slot while the judge may be answering", async () => {
    const judge = judgeSays(0.9);
    const lobby = await startedMatch();
    await leftPending(lobby, lobby.host.username, 1000);

    const res = await ask(lobby, lobby.host, "Is it an animal?");

    expect(res.status).toBe(409);
    expect(judge.calls).toHaveLength(0);
    expect(await asked(lobby)).toHaveLength(1);
  });
});

describe("two things at once", () => {
  it("asks the judge once when two players ask the same", async () => {
    const judge = judgeSays(0.9);
    const lobby = await startedMatch();
    const [host, other] = lobby.players;
    const real = TwentyQAnswer.findOne.bind(TwentyQAnswer);
    let second;
    // The second player asks while the first question is on its way to the judge.
    vi.spyOn(TwentyQAnswer, "findOne").mockImplementationOnce((...args) => ({
      lean: async () => {
        second = await ask(lobby, other, "is it an animal");
        return real(...args).lean();
      }
    }));

    const first = await ask(lobby, host, "Is it an animal?");

    expect([first.status, second.status]).toEqual([200, 409]);
    expect(second.body.message).toBe(
      "That question is already being answered."
    );
    expect(judge.calls).toHaveLength(1);
  });

  it("takes no guess judged against a match that has since restarted", async () => {
    const lobby = await startedMatch();
    const { username } = lobby.host;
    const { name } = await hidden(lobby);
    interleave("findOne", {
      matches: (filter) => `players.${username}` in filter,
      after: true,
      during: () =>
        Lobby.collection.updateOne(
          { lobbyId: lobby.lobbyId },
          { $set: { "gameState.startedAt": new Date(0) } }
        )
    });

    const res = await guess(lobby, lobby.host, name, 1);

    expect(res.status).toBe(409);
    expect((await gameState(lobby)).twentyq.guesses).toEqual({});
  });
});

// How the pool and the draw stand, so that a change of the rules shows up here.
describe("the rules of the pool", () => {
  it("caps a player at their share of the 20 questions, 10 for two", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    const [host, other] = lobby.players;

    for (let i = 0; i < 10; i++)
      expect((await ask(lobby, host, `Is it number ${i}?`)).status).toBe(200);
    const over = await ask(lobby, host, "Is it an animal?");

    expect(over.status).toBe(409);
    expect(over.body.message).toBe(
      "You have used your 10 questions of this round."
    );
    // The pool is not theirs to drain: the other player still has their questions.
    expect((await ask(lobby, other, "Is it a film?")).status).toBe(200);
  });

  it("never asks fewer than 3 questions of anyone", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch({ members: 7 });

    for (const text of ["One?", "Two?", "Three?"])
      expect((await ask(lobby, lobby.host, text)).status).toBe(200);
    expect((await ask(lobby, lobby.host, "Four?")).status).toBe(409);
  });

  it("does not charge a wrong guess against the player's share", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    const [host] = lobby.players;
    for (const text of ["One", "Two", "Three"]) await guess(lobby, host, text);

    for (let i = 0; i < 10; i++)
      expect((await ask(lobby, host, `Is it number ${i}?`)).status).toBe(200);
    expect((await ask(lobby, host, "One more?")).status).toBe(409);
  });

  it("uses up one question for a wrong guess", async () => {
    const lobby = await startedMatch();

    await guess(lobby, lobby.host, "Nyan Cat");
    expect(publicGameState(await lobby.document()).twentyq).toMatchObject({
      asked: [{ by: lobby.host.username, answer: "guess" }],
      left: 19
    });

    await guess(lobby, lobby.host, (await hidden(lobby)).name);
    expect((await gameState(lobby)).twentyq.solved).toEqual({
      [lobby.host.username]: { left: 19 }
    });
  });

  it("raises the share when a player leaves mid-round", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch({ members: 3 });
    await lobby.leave(lobby.players[2]);

    expect(publicGameState(await lobby.document()).twentyq.share).toBe(10);

    // The cap the server enforces has moved with the roster too.
    for (let i = 0; i < 7; i++)
      expect((await ask(lobby, lobby.host, `Is it number ${i}?`)).status).toBe(
        200
      );
  });

  it("spends no 21st slot on a wrong guess", async () => {
    const lobby = await startedMatch();
    await fillLog(lobby, 20);

    await guess(lobby, lobby.host, "Nyan Cat");

    const shown = publicGameState(await lobby.document());
    expect(shown.twentyq).toMatchObject({ left: 0 });
    expect((await gameState(lobby)).twentyq.asked).toHaveLength(20);
    expect(shown.twentyq.guessCounts).toEqual({ [lobby.host.username]: 1 });
  });

  it("admits one of two asks made at the last share slot", async () => {
    const judge = judgeSays(0.9);
    const lobby = await startedMatch();
    await fillLog(lobby, 9, lobby.host.username);
    const { round } = await gameState(lobby);

    const replies = await concurrently(2, (i) =>
      ask(lobby, lobby.host, `Is it number ${i}?`, round)
    );

    expect(replies.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(judge.calls).toHaveLength(1);
    expect(await asked(lobby)).toHaveLength(10);
  });

  it("draws no meme the lobby's previous match showed", async () => {
    judgeSays(0.9);
    const memes = [
      ...MEMES,
      ...["Doge", "Pepe", "Trollface"].map((name) => ({
        ...MEMES[0],
        name,
        aliases: []
      }))
    ];
    const lobby = await startedMatch({ memes, settings: { numQuestions: 3 } });
    const shown = async () =>
      (await gameState(lobby)).promptDocs.map((meme) => meme.name).sort();
    const first = await shown();
    for (let round = 1; round <= 3; round++) {
      await timeOut(lobby);
      await nextRound(lobby);
    }

    await lobby.readyAll();
    await lobby.start();

    // Three memes are left the match could take, and they are exactly the others.
    const others = memes
      .map((meme) => meme.name)
      .filter((name) => !first.includes(name))
      .sort();
    expect(await shown()).toEqual(others);
  });

  it("redraws the previous memes when the list cannot fill the match without them", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    const drawn = async () =>
      (await gameState(lobby)).promptDocs.map((meme) => meme.name).sort();
    const first = await drawn();
    for (let round = 1; round <= 3; round++) {
      await timeOut(lobby);
      await nextRound(lobby);
    }

    await lobby.readyAll();
    await lobby.start();

    expect(await drawn()).toEqual(first);
  });

  it("lets another lobby draw what this one has shown", async () => {
    judgeSays(0.9);
    await seedMemes();
    const one = await memeLobby();
    const other = await memeLobby();
    await one.start();
    for (let round = 1; round <= 3; round++) {
      await timeOut(one);
      await nextRound(one);
    }

    // The memes one lobby showed are stored with that lobby alone.
    expect((await gameState(one)).lastPrompts).toHaveLength(3);
    expect((await gameState(other)).lastPrompts).toBeUndefined();
    // A lobby that never played starts with the readiness its players already have.
    await other.start();
    expect((await gameState(other)).promptDocs).toHaveLength(3);
  });
});

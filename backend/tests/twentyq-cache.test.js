// The judge's stored answers: when they serve again, when not, and how many are kept.
import { beforeAll, describe, expect, it } from "vitest";
import TwentyQAnswer from "../models/TwentyQAnswer.js";
import TwentyQMeme from "../models/TwentyQMeme.js";
import { useJev } from "./helpers/jevFake.js";
import {
  ask,
  gameState,
  hidden,
  judgeSays,
  memeLobby,
  nextRound,
  startedMatch,
  timeOut
} from "./helpers/twentyqMatch.js";

useJev();
beforeAll(async () => {
  await TwentyQMeme.init();
  await TwentyQAnswer.init();
});

const asked = async (lobby) => (await gameState(lobby)).twentyq.asked;

describe("the stored answers", () => {
  const twice = async (between = async () => {}, probability = 0.9) => {
    const judge = judgeSays(probability);
    const first = await startedMatch();
    await ask(first, first.host, "Is it an animal?");
    const meme = await hidden(first);
    await between(meme);
    // A second match of one meme list meets the same meme within its three rounds.
    const second = await memeLobby({ settings: { numQuestions: 3 } });
    await second.start();
    for (let round = 1; (await hidden(second)).name !== meme.name; round++) {
      await timeOut(second);
      await nextRound(second);
    }
    const res = await ask(second, second.host, "Is it an animal?");
    return { judge, meme, second, res };
  };

  it("serves a later match from the store, in a slot and with no call", async () => {
    const { judge, second, res } = await twice();

    expect(res.body).toEqual({ answer: "yes" });
    expect(judge.calls).toHaveLength(1);
    expect(await asked(second)).toHaveLength(1);
  });

  it("asks again, and replaces the row, once the meme was edited", async () => {
    const { judge } = await twice((meme) =>
      TwentyQMeme.updateOne({ _id: meme._id }, { $inc: { __v: 1 } })
    );

    expect(judge.calls).toHaveLength(2);
    expect(await TwentyQAnswer.find({}, { _id: 0, stamp: 1 }).lean()).toEqual([
      { stamp: 1 }
    ]);
  });

  it("asks again where the judge could not tell", async () => {
    const { judge, res } = await twice(undefined, 0.5);

    expect(res.body).toEqual({ answer: "can't tell" });
    expect(judge.calls).toHaveLength(2);
    expect(await TwentyQAnswer.countDocuments()).toBe(0);
  });

  it("keeps at most 500 of one meme, and still answers past that", async () => {
    judgeSays(0.9);
    const lobby = await startedMatch();
    const { _id } = await hidden(lobby);
    await TwentyQAnswer.insertMany(
      Array.from({ length: 500 }, (_, i) => ({
        meme: _id,
        norm: `stored ${i}`,
        stamp: 0,
        answer: "no"
      }))
    );

    const res = await ask(lobby, lobby.host, "Is it an animal?");

    expect(res.body).toEqual({ answer: "yes" });
    expect(await TwentyQAnswer.countDocuments({ meme: _id })).toBe(500);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import textSafety from "../../test-fixtures/text-safety.json" with { type: "json" };
import AnswerName from "../models/AnswerName.js";
import Lobby from "../models/Lobby.js";
import AnswerTally from "../models/AnswerTally.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import {
  after,
  fakedRound,
  settle,
  stateOf,
  until
} from "./helpers/clockFixtures.js";
import { socketFake } from "./helpers/fakes.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function closeRound(lobby, openedAt) {
  vi.setSystemTime(after(openedAt, 60_000));
  await lobby.closeDue();
  await until(async () => (await stateOf(lobby)).phase === "CLOSED");
}

const KNOWLEDGE = { members: 3, type: "versus-knowledge" };

describe("tally of wrong knowledge answers", () => {
  it("stores a typo and a known answer name as two rows with no player, and not random letters", async () => {
    await AnswerName.create({ name: "Doge", norm: "doge", count: 1 });
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    const [a, b, c] = lobby.players;
    const correct = await lobby.correctOption();
    await lobby.submit(a, `${correct}x`);
    await lobby.submit(b, "Doge");
    await lobby.submit(c, "asdfgh");
    await closeRound(lobby, openedAt);

    await until(async () => (await AnswerTally.countDocuments()) === 2);
    const questionId = (await stateOf(lobby)).question._id;
    const rows = await AnswerTally.find().lean();
    expect(
      rows.map(({ norm, count, nearMiss }) => [norm, count, nearMiss]).sort()
    ).toEqual(
      [
        [
          `${correct
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, " ")
            .trim()}x`,
          1,
          true
        ],
        ["doge", 1, false]
      ].sort()
    );
    for (const row of rows) {
      expect(String(row.questionId)).toBe(String(questionId));
      expect(Object.keys(row).sort()).toEqual(
        [
          "__v",
          "_id",
          "count",
          "lastAt",
          "nearMiss",
          "norm",
          "questionId",
          "sample"
        ].sort()
      );
    }
  });

  it("adds to an earlier tally of the same answer and keeps its first sample: count 2", async () => {
    await AnswerName.create({ name: "Doge", norm: "doge", count: 1 });
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    const questionId = (await stateOf(lobby)).question._id;
    await AnswerTally.create({
      questionId,
      norm: "doge",
      sample: "DOGE",
      count: 1,
      lastAt: new Date(0)
    });
    await lobby.submit(lobby.players[0], "doge!");
    await closeRound(lobby, openedAt);

    await until(async () => (await AnswerTally.findOne())?.count === 2);
    const row = await AnswerTally.findOne().lean();
    expect(row.sample).toBe("DOGE");
    expect(row.lastAt).toEqual(after(openedAt, 60_000));
  });

  it("counts two players who typed the same wrong answer in one round: count 2", async () => {
    await AnswerName.create({ name: "Doge", norm: "doge", count: 1 });
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    await lobby.submit(lobby.players[0], "Doge");
    await lobby.submit(lobby.players[1], "doge");
    await closeRound(lobby, openedAt);

    await until(async () => (await AnswerTally.findOne())?.count === 2);
    expect(await AnswerTally.countDocuments()).toBe(1);
  });

  it("cuts the stored sample to 40 characters", async () => {
    await AnswerName.create({ name: "x", norm: "a".repeat(40), count: 1 });
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    await lobby.submit(lobby.players[0], `${"A".repeat(40)}`);
    await closeRound(lobby, openedAt);

    await until(async () => (await AnswerTally.countDocuments()) === 1);
    expect((await AnswerTally.findOne().lean()).sample).toHaveLength(40);
  });

  it("does not store a correct answer or a one-character answer", async () => {
    await AnswerName.create({ name: "a", norm: "a", count: 1 });
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    await lobby.submit(lobby.players[0], await lobby.correctOption());
    await lobby.submit(lobby.players[1], "a");
    await closeRound(lobby, openedAt);

    await settle();
    expect(await AnswerTally.countDocuments()).toBe(0);
  });

  it("does not store a blocked near miss (text-safety fixture blocked row 22) but stores a harmless one", async () => {
    const slur = textSafety.blocked[22].input;
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    // The stored question and the round's copy of it both ask for the made-up answer.
    await KnowledgeQuestion.updateOne(
      { _id: (await stateOf(lobby)).question._id },
      { correctOption: `${slur}x` }
    );
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $set: {
          "gameState.question.correctOption": `${slur}x`,
          // The submit route already refuses a slur, so the answer is stored as if it got through.
          [`gameState.answers.${lobby.players[0].username}`]: { option: slur }
        }
      }
    );
    await lobby.submit(lobby.players[1], `${slur}y`);
    await closeRound(lobby, openedAt);

    await until(async () => (await AnswerTally.countDocuments()) === 1);
    await settle();
    expect(await AnswerTally.find({ norm: slur }).lean()).toEqual([]);
    expect((await AnswerTally.find().lean())[0].norm).toBe(`${slur}y`);
  });

  it("does not store a 41-character answer that is a known name", async () => {
    await AnswerName.create({ name: "x", norm: "a".repeat(41), count: 1 });
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    await lobby.submit(lobby.players[0], "A".repeat(41));
    await closeRound(lobby, openedAt);

    await settle();
    expect(await AnswerTally.countDocuments()).toBe(0);
  });

  it("does not tally a classic round", async () => {
    const { lobby, openedAt } = await fakedRound();
    await lobby.submit(lobby.players[0], 1);
    await closeRound(lobby, openedAt);

    await settle();
    expect(await AnswerTally.countDocuments()).toBe(0);
  });

  it("leaves the round closed and revealed when the tally write throws, and logs it once", async () => {
    await AnswerName.create({ name: "Doge", norm: "doge", count: 1 });
    const failure = new Error("tally write refused");
    vi.spyOn(AnswerTally, "bulkWrite").mockRejectedValue(failure);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    await lobby.submit(lobby.players[0], "Doge");
    await closeRound(lobby, openedAt);

    await until(() => logged.mock.calls.length > 0);
    expect(logged.mock.calls.filter(([, e]) => e === failure)).toHaveLength(1);
    const state = await stateOf(lobby);
    expect(state.phase).toBe("CLOSED");
    const reveal = socketFake.emitted.findLast(
      ({ event }) => event === "updateState"
    );
    expect(reveal.payload.gameState.question.correctOption).toBe(
      state.question.correctOption
    );
  });
});

describe("tally of a correct answer with extra typed text", () => {
  it("stores nothing for the correct answer followed by a stranger's email address", async () => {
    const { lobby, openedAt } = await fakedRound(KNOWLEDGE);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question.correctOption": "doge" } }
    );
    await lobby.submit(lobby.players[0], "doge alice@example.com");
    await closeRound(lobby, openedAt);

    await settle();
    expect(await AnswerTally.find().lean()).toEqual([]);
  });
});

describe("AnswerTally indexes", () => {
  it("has a unique question and answer key and a 90 day expiry for tallies under 3", async () => {
    await AnswerTally.init();
    const indexes = await AnswerTally.collection.indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { questionId: 1, norm: 1 },
        unique: true
      })
    );
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { lastAt: 1 },
        expireAfterSeconds: 7_776_000,
        partialFilterExpression: { count: { $lt: 3 } }
      })
    );
  });
});

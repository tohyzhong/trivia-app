import { afterEach, describe, expect, it, vi } from "vitest";
import AnswerTally from "../models/AnswerTally.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { settle } from "./helpers/clockFixtures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

// The dashboard's editor sends the whole question back with what was changed.
const edit = async (type, Model, _id, change) => {
  const question = await Model.findById(_id).lean();
  const res = await request
    .put(`/api/questions/update-${type}/${_id}`)
    .set("Cookie", fixtures.admin.cookie)
    .send({ ...question, ...change });
  expect(res.status).toBe(200);
};

describe("a round still open when the question is edited", () => {
  const openRound = async (type) => {
    const lobby = await createLobby({
      type,
      members: 1,
      settings: { difficulty: 1, numQuestions: 3 }
    });
    await lobby.start();
    const { question } = (await lobby.document()).gameState;
    return { lobby, question };
  };

  const answerAndClose = async (lobby, option) => {
    await lobby.submit(lobby.host, option);
    await lobby.lock(lobby.host);
    expect((await lobby.document()).gameState.phase).toBe("CLOSED");
    await settle();
  };

  it("adds no figures and no typed answers for the answer it was asked with", async () => {
    const { lobby, question } = await openRound("solo-knowledge");
    await edit("knowledge", KnowledgeQuestion, question._id, {
      correctOption: "Cheems"
    });

    // A near miss of the old answer, which the new one must not be offered as a spelling.
    await answerAndClose(lobby, `${question.correctOption}x`);

    const { stats } = await KnowledgeQuestion.findById(question._id).lean();
    expect(stats).toMatchObject({ answered: 0, correct: 0 });
    expect(await AnswerTally.countDocuments()).toBe(0);
  });

  it.each([
    ["keyed option", (q) => ({ correctOption: (q.correctOption % 4) + 1 })],
    ["options", () => ({ options: ["W", "X", "Y", "Z"] })]
  ])("adds no figures to a classic question with new %s", async (_, change) => {
    const { lobby, question } = await openRound("solo-classic");
    await edit("classic", ClassicQuestion, question._id, change(question));

    await answerAndClose(lobby, question.correctOption);

    const { stats } = await ClassicQuestion.findById(question._id).lean();
    expect(stats?.answered ?? 0).toBe(0);
    expect(stats?.picks ?? {}).toEqual({});
  });
});

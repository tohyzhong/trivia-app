import { describe, expect, it } from "vitest";
import { purgeRetiredQuestions } from "../game/questionBank.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { png, storedPicture, upload } from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const served = async (path) => (await request.get(path)).status;

// A knowledge match on a question that shows `old`, and no other question shows it.
async function matchShowing(old) {
  const lobby = await createLobby({ type: "versus-knowledge" });
  await KnowledgeQuestion.updateMany({}, { question: old });
  await lobby.start();
  const { gameState } = await lobby.document();
  const id = gameState.questionIds[0];
  await KnowledgeQuestion.updateMany(
    { _id: { $ne: id } },
    { question: await storedPicture("other") }
  );
  return { lobby, id };
}

const replace = async (id, picture) => {
  const { correctOption, difficulty } = await KnowledgeQuestion.findById(id);
  const res = await request
    .put(`/api/questions/update-knowledge/${id}`)
    .set("Cookie", fixtures.admin.cookie)
    .send({ question: picture, correctOption, difficulty, rights: RIGHTS });
  expect(res.status).toBe(200);
};

// The match is over and its lobby waits for the next one.
const endMatch = (lobby) =>
  Lobby.updateOne(
    { lobbyId: lobby.lobbyId },
    { "gameState.phase": "LOBBY", "gameState.question": null }
  );

describe("a question picture replaced while a match shows it", () => {
  it("is served until the match has moved on, and removed by the clean-up after", async () => {
    const old = await storedPicture("old");
    const next = await storedPicture("next");
    const { lobby, id } = await matchShowing(old);

    await replace(id, next);
    await purgeRetiredQuestions();

    expect(await served(old)).toBe(200);
    await endMatch(lobby);
    await purgeRetiredQuestions();
    expect([await served(old), await served(next)]).toEqual([404, 200]);
  });

  it("leaves nothing behind after two replacements in a row", async () => {
    const [first, second, third] = [
      await storedPicture("first"),
      await storedPicture("second"),
      await storedPicture("third")
    ];
    const { lobby, id } = await matchShowing(first);

    await replace(id, second);
    await replace(id, third);
    await endMatch(lobby);
    await purgeRetiredQuestions();

    expect([
      await served(first),
      await served(second),
      await served(third)
    ]).toEqual([404, 404, 200]);
  });

  // An upload alone does not take back a removal: a question has to show the picture.
  it.each([
    ["goes when no question takes it", false, 404],
    ["stays when a saved question takes it", true, 200]
  ])("uploaded again while it waits, %s", async (_case, saved, status) => {
    const author = await createUser();
    const sendPicture = async () =>
      (await upload("question", author, png(8, 8))).body.picture;
    const old = await sendPicture();
    const { lobby, id } = await matchShowing(old);
    await replace(id, await storedPicture("next"));

    expect(await sendPicture()).toBe(old);
    if (saved) {
      const { _id } = await KnowledgeQuestion.findOne({ _id: { $ne: id } });
      await replace(_id, old);
    }
    await endMatch(lobby);
    await purgeRetiredQuestions();

    expect(await served(old)).toBe(status);
  });
});

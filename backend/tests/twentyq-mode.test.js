// Who may set up Meme 20 Questions, and what a match of it shows.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { publicGameState } from "../game/publicState.js";
import Lobby from "../models/Lobby.js";
import TwentyQMeme from "../models/TwentyQMeme.js";
import { useJev } from "./helpers/jevFake.js";
import { give, stockOf, use } from "./helpers/powerups.js";
import { request } from "./helpers/testApp.js";
import {
  MEMES,
  gameState,
  memeLobby,
  nextRound,
  seedMemes,
  startedMatch,
  timeOut
} from "./helpers/twentyqMatch.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

const OFF = "Meme 20 Questions is not available right now.";
const UNFIT = "This mode does not fit that lobby type.";

useJev();
beforeAll(() => TwentyQMeme.init());

const save = (lobby, type) =>
  request
    .post(
      `/api/${type.includes("knowledge") ? "knowledgelobby" : "lobby"}/updateSettings/${lobby.lobbyId}`
    )
    .set("Cookie", lobby.host.cookie)
    .send({
      gameSettings: {
        name: "Test lobby",
        difficulty: 5,
        publicVisible: false,
        numQuestions: 3,
        timePerQuestion: 60,
        ...(type.includes("knowledge")
          ? { community: false }
          : { categories: ["General"] }),
        ruleset: "twentyq"
      }
    });

const start = (lobby) =>
  request
    .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie);

const check = (player) =>
  request.get("/api/lobby/check").set("Cookie", player.cookie);

describe("choosing the mode", () => {
  it.each([
    ["versus-knowledge", 2],
    ["solo-knowledge", 1]
  ])("is taken by a %s lobby", async (type, members) => {
    const lobby = await createLobby({ type, members });

    expect((await save(lobby, type)).status).toBe(200);
  });

  it.each([
    ["versus-classic", 2],
    ["coop-knowledge", 2]
  ])("does not fit a %s lobby", async (type, members) => {
    const lobby = await createLobby({ type, members });

    const res = await save(lobby, type);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(UNFIT);
  });

  it("is offered and saved only while the judge is switched on", async () => {
    const lobby = await createLobby({ type: "versus-knowledge" });
    expect((await check(lobby.host)).body.twentyqAvailable).toBe(true);

    vi.stubEnv("JEV_ENABLED", "false");
    const res = await save(lobby, "versus-knowledge");

    expect((await check(lobby.host)).body.twentyqAvailable).toBe(false);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(OFF);
    expect((await lobby.document()).gameSettings.ruleset).not.toBe("twentyq");
  });

  it("does not start a lobby once the judge is switched off", async () => {
    await seedMemes();
    const lobby = await memeLobby();

    vi.stubEnv("JEV_ENABLED", "false");
    const res = await start(lobby);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(OFF);
    expect((await gameState(lobby)).phase).toBe("LOBBY");
  });

  it("refuses a save of other fields while the stored ruleset is twentyq and the judge is off", async () => {
    const lobby = await createLobby({
      type: "solo-knowledge",
      members: 1
    });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameSettings.ruleset": "twentyq" } }
    );
    const before = (await lobby.document()).gameSettings;
    vi.stubEnv("JEV_ENABLED", "false");

    const res = await request
      .post(`/api/knowledgelobby/updateSettings/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie)
      .send({
        gameSettings: {
          name: "Renamed lobby",
          difficulty: 5,
          publicVisible: false,
          numQuestions: 3,
          timePerQuestion: 60,
          community: false
        }
      });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(OFF);
    expect((await lobby.document()).gameSettings).toEqual(before);
  });

  it("is refused to a guest, saving and starting", async () => {
    await seedMemes();
    const lobby = await createLobby({
      type: "solo-knowledge",
      guest: true
    });

    const saved = await save(lobby, "solo-knowledge");

    expect(saved.status).toBe(403);
    expect((await lobby.document()).gameSettings.ruleset).not.toBe("twentyq");

    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameSettings.ruleset": "twentyq" } }
    );
    expect((await start(lobby)).status).toBe(403);
  });

  it.each(["Double Points", "Add Time", "Hint Boost"])(
    "refuses %s without taking it from the stock",
    async (name) => {
      const lobby = await startedMatch();
      const stock = { hintBoosts: 1, addTimes: 1, doublePoints: 1 };
      await give(lobby.host, stock);

      const res = await use(lobby, lobby.host, name);

      expect(res.status).toBe(409);
      expect(await stockOf(lobby.host)).toMatchObject(stock);
    }
  );
});

// Every text and id that would tell a player which meme is hidden.
const tells = (memes) =>
  memes.flatMap(({ _id, name, aliases, description }) => [
    String(_id),
    name,
    ...aliases,
    description
  ]);

const shown = async (lobby) => publicGameState(await lobby.document());

// The pre-reveal payload of every round of one match, by the meme hidden in it.
async function openPayloads(lobby) {
  const seen = {};
  for (let round = 1; round <= MEMES.length; round++) {
    const stored = await lobby.document();
    seen[stored.gameState.promptDocs[round - 1].name] =
      publicGameState(stored).question;
    await timeOut(lobby);
    if (round < MEMES.length) await nextRound(lobby);
  }
  return seen;
}

describe("a match", () => {
  it("draws the memes whole and shows nothing that tells which one is hidden", async () => {
    const lobby = await startedMatch();

    const stored = await lobby.document();
    const state = publicGameState(stored);

    expect(stored.gameState.promptDocs.map((m) => m.name).sort()).toEqual(
      MEMES.map((m) => m.name).sort()
    );
    expect(Object.keys(state.question).sort()).toEqual(["_id", "question"]);
    expect(state.question.question).toBe("?");
    const sent = JSON.stringify(state);
    for (const tell of tells(await TwentyQMeme.find().lean()))
      expect(sent).not.toContain(tell);
  });

  it("draws approved memes only", async () => {
    await seedMemes();
    await seedMemes([
      { ...MEMES[0], name: "Doge", aliases: [], approved: false }
    ]);
    const lobby = await memeLobby({ settings: { numQuestions: 4 } });

    const res = await start(lobby);

    expect(res.status).toBe(409);
    expect((await gameState(lobby)).phase).toBe("LOBBY");
  });

  it("publishes nothing equal for two rounds on the same meme", async () => {
    await seedMemes();
    const settings = { numQuestions: MEMES.length };
    const [first, second] = [
      await memeLobby({ settings }),
      await memeLobby({ settings })
    ];
    await first.start();
    await second.start();

    const one = await openPayloads(first);
    const two = await openPayloads(second);

    for (const { name } of MEMES) {
      expect(one[name]._id).toBeDefined();
      expect(String(one[name]._id)).not.toBe(String(two[name]._id));
    }
  });

  it("gives each round 120 seconds, whatever the lobby's time limit", async () => {
    const lobby = await startedMatch({ settings: { timePerQuestion: 10 } });
    const length = (state) => state.deadlineAt - state.lastUpdate;
    expect(length(await gameState(lobby))).toBe(120_000);

    await timeOut(lobby);
    const next = await nextRound(lobby);

    expect(next.round).toBe(2);
    expect(length(next)).toBe(120_000);
    expect((await shown(lobby)).question.question).toBe("?");
  });
});

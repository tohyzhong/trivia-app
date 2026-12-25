import { afterEach, describe, expect, it, vi } from "vitest";
import { publicGameState } from "../game/publicState.js";
import AnswerTally from "../models/AnswerTally.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Lobby from "../models/Lobby.js";
import Prompt from "../models/Prompt.js";
import prompts from "../scripts/fixtures/prompts.json" with { type: "json" };
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { give, stockOf, use } from "./helpers/powerups.js";
import { request } from "./helpers/testApp.js";

const [cats] = prompts;
const UNFIT = "This mode does not fit that lobby type.";

// Prompts with the same answers, so a test knows them whichever prompt a round draws.
const seedPrompts = (count = 3, fields = {}) =>
  Prompt.insertMany(
    Array.from({ length: count }, (_, i) => ({
      question: `Name a cat meme ${i}`,
      approved: true,
      createdBy: "staffwriter",
      answers: cats.answers,
      ...fields
    }))
  );

const crowdLobby = (options = {}) =>
  createLobby({
    type: "versus-knowledge",
    settings: { ruleset: "rarehunt" },
    ...options
  });

const started = async (options) => {
  await seedPrompts();
  const lobby = await crowdLobby(options);
  await lobby.start();
  return lobby;
};

// Plays the open round: each player types their entry of `typed` (null skips), then the round
// closes.
async function playRound(lobby, typed) {
  for (const [i, player] of lobby.players.entries()) {
    if (typed[i] !== null) await lobby.submit(player, typed[i]);
  }
  if (typed.includes(null)) {
    await lobby.openedSecondsAgo(120);
    await lobby.closeDue();
  } else {
    await lobby.lockAll();
  }
  return (await lobby.document()).gameState;
}

const nextRound = async (lobby) => {
  for (const player of lobby.players) await lobby.advance(player);
  return (await lobby.document()).gameState;
};

const names = (lobby) => lobby.players.map((p) => p.username);

const tallies = () =>
  AnswerTally.find({}, { _id: 0, norm: 1, count: 1, kind: 1 }).lean();

afterEach(() => vi.restoreAllMocks());

describe("starting a crowd match", () => {
  it("shows the prompt's text and keeps its answer list on the server", async () => {
    const lobby = await started();

    const stored = await lobby.document();
    const shown = publicGameState(stored);

    expect(stored.gameState.promptDocs).toHaveLength(3);
    expect(Object.keys(shown.question).sort()).toEqual(["_id", "question"]);
    expect(shown.question.question).toMatch(/^Name a cat meme [0-2]$/);
    expect(JSON.stringify(shown)).not.toMatch(
      /Grumpy|krillion|promptDocs|staffwriter/
    );
  });

  it("sends no answer list in any reply or message of an open round", async () => {
    const lobby = await started();
    const [host, other] = lobby.players;
    const call = (path) =>
      request
        .post(`/api/lobby/${path}/${lobby.lobbyId}`)
        .set("Cookie", host.cookie);

    const replies = [
      await call("connect"),
      await request.get("/api/lobby/check").set("Cookie", host.cookie),
      await lobby.submit(host, "Cat"),
      await lobby.lock(host),
      await lobby.submit(other, "Cat")
    ];
    const sent = JSON.stringify([
      replies.map((reply) => reply.body),
      socketFake.emitted
    ]);

    expect(replies.map((reply) => reply.status)).toEqual([
      200, 200, 200, 200, 200
    ]);
    expect(sent).toContain("Name a cat meme");
    expect(sent).not.toMatch(/Grumpy|krillion|promptDocs|staffwriter/);
  });

  it("needs as many approved prompts as questions", async () => {
    await seedPrompts(2);
    await seedPrompts(1, { approved: false });
    await seedPrompts(1, { retired: true });
    const lobby = await crowdLobby();

    const res = await request
      .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie);

    expect(res.status).toBe(409);
    expect(res.body.message).toContain("are only 2 questions available");
  });

  it("is refused to a classic lobby, saved or already stored", async () => {
    const lobby = await createLobby();
    const save = await request
      .post(`/api/lobby/updateSettings/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie)
      .send({
        gameSettings: {
          name: "Test lobby",
          numQuestions: 3,
          timePerQuestion: 20,
          difficulty: 2,
          categories: ["General"],
          publicVisible: false,
          ruleset: "rarehunt"
        }
      });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameSettings.ruleset": "rarehunt" } }
    );

    const start = await request
      .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie);

    expect([save.status, save.body]).toEqual([400, { message: UNFIT }]);
    expect([start.status, start.body]).toEqual([409, { message: UNFIT }]);
  });
});

describe("a crowd match", () => {
  it("scores by the tiers it started with and reveals the answers given", async () => {
    const lobby = await started();
    const [a, b] = names(lobby);
    await Prompt.updateMany({}, { $set: { "answers.$[].tier": "krillion" } });

    const state = await playRound(lobby, ["grumpycat", "Cat"]);
    const shown = publicGameState(await lobby.document());

    expect(state.playerStates[a].score).toBe(10);
    expect(state.playerStates[b].score).toBe(0);
    expect(shown.reveal).toEqual([
      { name: "Grumpy Cat", tier: "common", points: 10, players: [a] },
      { name: "Cat", tier: null, points: 0, players: [b] }
    ]);
    expect(Object.keys(shown.question).sort()).toEqual(["_id", "question"]);
    expect(JSON.stringify(shown)).not.toMatch(/Maru|promptDocs|staffwriter/);
    // A prompt has no single right answer to be near to.
    expect(Object.values(state.answers).some((x) => "near" in x)).toBe(false);
  });

  it("clears the reveal when the next prompt opens and the prompts when it ends", async () => {
    const lobby = await started();
    await playRound(lobby, ["Maru", "Maru"]);

    const second = await nextRound(lobby);
    expect(second.reveal).toEqual([]);
    expect(second.question.question).toBe(second.promptDocs[1].question);

    for (let round = 2; round <= 3; round++) {
      await playRound(lobby, ["Maru", "Maru"]);
      await nextRound(lobby);
    }
    const ended = (await lobby.document()).gameState;
    expect(ended.phase).toBe("LOBBY");
    expect(ended).not.toHaveProperty("promptDocs");
    expect(ended).not.toHaveProperty("reveal");
    expect(ended.lastMatch[names(lobby)[0]].score).toBe(300);
  });

  it.each(["Double Points", "Hint Boost"])(
    "refuses %s without taking it",
    async (name) => {
      const lobby = await started();
      await give(lobby.host, { doublePoints: 1, hintBoosts: 1 });
      const before = await stockOf(lobby.host);

      const res = await use(lobby, lobby.host, name);

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        message: `${name} cannot be used in this scoring mode.`
      });
      expect(await stockOf(lobby.host)).toEqual(before);
    }
  );
});

describe("the edges of a crowd round", () => {
  it("takes an answer of 100 characters and refuses one of 101", async () => {
    const lobby = await started();

    const full = await lobby.submit(lobby.host, "a".repeat(100));
    const over = await lobby.submit(lobby.host, "a".repeat(101));

    expect([full.status, over.status]).toEqual([200, 400]);
  });

  it("scores nothing when no typed answer is on the list", async () => {
    const lobby = await started();

    const state = await playRound(lobby, ["Cat", "Dog"]);

    expect(state.reveal.map((row) => [row.name, row.tier, row.points])).toEqual(
      expect.arrayContaining([
        ["Cat", null, 0],
        ["Dog", null, 0]
      ])
    );
    expect(state.reveal).toHaveLength(2);
    expect(names(lobby).map((n) => state.playerStates[n].score)).toEqual([
      0, 0
    ]);
  });

  it("closes with an empty reveal and nothing stored when nobody answered", async () => {
    const lobby = await started();

    const state = await playRound(lobby, [null, null]);

    expect(state.phase).toBe("CLOSED");
    expect(state.reveal).toEqual([]);
    expect(await CrowdAnswer.countDocuments()).toBe(0);
  });
});

describe("what a closed crowd round stores", () => {
  const rowsOf = async (user) =>
    CrowdAnswer.find({ user }, { _id: 0, prompt: 1, answer: 1 }).lean();

  it("counts an account's first answer to a prompt only, and no skip", async () => {
    const lobby = await started();
    const [a, b] = names(lobby);

    const first = await playRound(lobby, ["Maru", null]);
    const prompt = first.promptDocs[0];
    const maru = prompt.answers.find((x) => x.name === "Maru")._id;
    await vi.waitFor(async () => expect(await rowsOf(a)).toHaveLength(1));
    expect(await rowsOf(a)).toEqual([{ prompt: prompt._id, answer: maru }]);
    expect(await rowsOf(b)).toEqual([]);

    for (let round = 2; round <= 3; round++) {
      await nextRound(lobby);
      await playRound(lobby, ["Cat", null]);
    }
    await nextRound(lobby);
    await vi.waitFor(async () => expect(await rowsOf(a)).toHaveLength(3));

    // The same three prompts again: the host's later answers add no row, the skipper's count.
    await lobby.readyAll();
    await lobby.start();
    for (let round = 1; round <= 3; round++) {
      await playRound(lobby, ["Nyan Cat", "Nyan Cat"]);
      await nextRound(lobby);
    }
    await vi.waitFor(async () => expect(await rowsOf(b)).toHaveLength(3));
    expect(await rowsOf(a)).toHaveLength(3);
    expect((await rowsOf(a)).map((r) => r.answer)).toContainEqual(maru);
  });

  it("queues an unlisted answer once, counted for each player who typed it", async () => {
    const lobby = await started();

    await playRound(lobby, ["Cat", "Maru"]);
    await vi.waitFor(async () =>
      expect(await tallies()).toEqual([
        { norm: "cat", count: 1, kind: "prompt" }
      ])
    );
    await nextRound(lobby);
    await AnswerTally.deleteMany();
    await playRound(lobby, ["Loaf cat", "loaf  CAT!"]);

    await vi.waitFor(async () =>
      expect(await tallies()).toEqual([
        { norm: "loaf cat", count: 2, kind: "prompt" }
      ])
    );
  });

  it("queues no answer of one character", async () => {
    const lobby = await started();

    await playRound(lobby, ["x", "Cat"]);

    await vi.waitFor(async () =>
      expect((await tallies()).map((t) => t.norm)).toEqual(["cat"])
    );
  });

  it("starts no new suggestion for a prompt that has 200", async () => {
    const lobby = await started();
    const { _id } = (await lobby.document()).gameState.promptDocs[0];
    await AnswerTally.insertMany(
      Array.from({ length: 200 }, (_, i) => ({
        questionId: _id,
        norm: `junk ${i}`,
        sample: `junk ${i}`,
        count: 1,
        kind: "prompt",
        lastAt: new Date()
      }))
    );

    const state = await playRound(lobby, ["One too many", "junk 7"]);

    expect(state.phase).toBe("CLOSED");
    await vi.waitFor(async () =>
      expect((await AnswerTally.findOne({ norm: "junk 7" })).count).toBe(2)
    );
    expect(await AnswerTally.countDocuments({ questionId: _id })).toBe(200);
  });

  it("stays closed when its answers cannot be stored", async () => {
    const lobby = await started();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(CrowdAnswer, "bulkWrite").mockRejectedValue(new Error("db down"));

    const state = await playRound(lobby, ["Maru", "Maru"]);

    expect(state.phase).toBe("CLOSED");
    expect(state.playerStates[names(lobby)[0]].score).toBe(100);
    await vi.waitFor(() =>
      expect(log).toHaveBeenCalledWith(
        "Crowd answers failed",
        expect.any(Error)
      )
    );
  });

  it("is nothing for a guest", async () => {
    await seedPrompts();
    const lobby = await crowdLobby({ type: "solo-knowledge", guest: true });
    await lobby.start();
    // Both writes are called as the round closes, so a call that did not happen never will.
    const writes = [
      vi.spyOn(CrowdAnswer, "bulkWrite"),
      vi.spyOn(AnswerTally, "updateOne")
    ];

    const state = await playRound(lobby, ["Cat"]);

    expect(state.phase).toBe("CLOSED");
    for (const write of writes) expect(write).not.toHaveBeenCalled();
  });
});

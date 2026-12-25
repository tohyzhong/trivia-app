// The draws a crowd match can take: the prompts stored for the mode, as the model rules
// allow them.
import { describe, expect, it } from "vitest";
import { draw } from "../game/questionBank.js";
import { migrateLegacyLobbies } from "../game/transition.js";
import Lobby from "../models/Lobby.js";
import Prompt from "../models/Prompt.js";
import mongoose from "mongoose";
import prompts from "../scripts/fixtures/prompts.json" with { type: "json" };
import { createLobby } from "./helpers/lobbyBuilder.js";

const [cats] = prompts;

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

describe("the prompts a match can take", () => {
  it("never draws a stored prompt that breaks the model's rules", async () => {
    const sound = await seedPrompts(3);
    // Written past the model: two answers answer to one name.
    await Prompt.collection.insertOne({
      question: "Name a meme with two of one",
      approved: true,
      answers: ["Maru", "maru!", "Nyan"].map((name) => ({
        _id: new mongoose.Types.ObjectId(),
        name,
        aliases: [],
        tier: "common"
      }))
    });

    const drawn = await draw({ type: "prompts", count: 4 });

    expect(drawn.questionIds.map(String).sort()).toEqual(
      sound.map((p) => String(p._id)).sort()
    );
    expect((await draw({ type: "prompts", count: 3 })).promptDocs).toHaveLength(
      3
    );
  });

  it("are dropped with the answers shown when an old running match is ended", async () => {
    const lobby = await started();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $set: { "gameState.reveal": [], status: "in-progress" },
        $unset: { "gameState.phase": "" }
      }
    );
    vi.spyOn(console, "info").mockImplementation(() => {});

    await migrateLegacyLobbies();

    const { gameState } = await lobby.document();
    expect(gameState).not.toHaveProperty("promptDocs");
    expect(gameState).not.toHaveProperty("reveal");
  });
});

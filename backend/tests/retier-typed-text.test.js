import { describe, expect, it } from "vitest";
import { recordCrowdAnswers } from "../game/crowdRecord.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import User from "../models/User.js";
import { retierPrompts } from "../utils/retier.js";
import {
  SPREAD,
  SPREAD_TIERS,
  SPREAD_UNLISTED,
  answeredAs,
  answeredTyped,
  seedPrompt,
  tiersOf
} from "./helpers/crowdAnswers.js";

describe("what a closed round keeps of an unlisted answer", () => {
  it("keeps what it said, normalised, with the stored row", async () => {
    const prompt = await seedPrompt();
    await User.create({
      username: "regular",
      email: "regular@example.test",
      password: "not a sign-in",
      verified: true
    });

    await recordCrowdAnswers(
      {
        gameState: {
          promptDocs: [prompt.toObject()],
          round: 1,
          answers: { regular: { option: "cat  bread!" } }
        },
        players: { regular: {} }
      },
      new Date()
    );

    const [row] = await CrowdAnswer.find({ user: "regular" }).lean();
    expect(row.answer).toBe(null);
    expect(row.text).toBe("cat bread");
  });

  it("keeps no text for an answer given as an option number", async () => {
    const prompt = await seedPrompt();
    await User.create({
      username: "regular",
      email: "regular@example.test",
      password: "not a sign-in",
      verified: true
    });

    await recordCrowdAnswers(
      {
        gameState: {
          promptDocs: [prompt.toObject()],
          round: 1,
          answers: { regular: { option: 3 } }
        },
        players: { regular: {} }
      },
      new Date()
    );

    const [row] = await CrowdAnswer.find({ user: "regular" }).lean();
    expect(row.answer).toBe(null);
    expect(row.text).toBeUndefined();
  });
});

describe("the re-tiering once staff add an answer players had typed", () => {
  it("counts the accounts whose stored text typed it", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, 61);
    await answeredTyped(prompt, "Cat Bread", 40);
    prompt.answers.push({ name: "Cat Bread", tier: "common" });
    await prompt.save();

    await retierPrompts();

    // 110 of the 200 counted answers are Cat Bread, 55%: common; the rest keep their shares
    expect(await tiersOf(prompt)).toEqual([...SPREAD_TIERS, "common"]);
  });

  it("counts a stored text typed as the added answer's alias", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, 81);
    await answeredTyped(prompt, "BREAD  cat", 20);
    prompt.answers.push({
      name: "Cat Bread",
      aliases: ["bread cat"],
      tier: "common"
    });
    await prompt.save();

    await retierPrompts();

    // 20 of the 200 counted answers are Cat Bread by its alias, 10%: uncommon
    expect(await tiersOf(prompt)).toEqual([...SPREAD_TIERS, "uncommon"]);
  });

  it("counts no added answer for a game-banned account's stored text", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    await answeredTyped(prompt, "Cat Bread", 60, { gameBan: true });
    prompt.answers.push({ name: "Cat Bread", tier: "common" });
    await prompt.save();

    await retierPrompts();

    // counted, the 60 would put Cat Bread at 60 of 260, over 20%: common
    expect(await tiersOf(prompt)).toEqual([...SPREAD_TIERS, "krillion"]);
  });
});

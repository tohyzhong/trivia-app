import { afterEach, describe, expect, it, vi } from "vitest";
import { RETIER_SHARE, tiersFromCounts } from "../game/crowd.js";
import { recordCrowdAnswers } from "../game/crowdRecord.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Prompt from "../models/Prompt.js";
import User from "../models/User.js";
import { retierPrompts } from "../utils/retier.js";
import runSchedulers from "../utils/tasks.js";
import {
  SPREAD,
  SPREAD_TIERS,
  SPREAD_UNLISTED,
  answered,
  answeredAs,
  seedPrompt,
  tiersOf,
  WRONG
} from "./helpers/crowdAnswers.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

const jobs = vi.hoisted(() => []);
vi.mock("node-cron", () => ({
  default: {
    schedule: (when, run, options) => jobs.push({ when, run, options })
  }
}));

afterEach(() => vi.restoreAllMocks());

describe("the daily re-tiering", () => {
  it("gives each listed answer the tier of its share of the counted answers", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);

    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS);
  });

  it("leaves a prompt with 199 counted answers as the editor set it", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED - 1);

    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(WRONG);
  });
});

describe("whose answers the re-tiering counts", () => {
  it("counts no answer of an unverified account", async () => {
    // counted, the five would make 205 and drop Nyan Cat's 6 below 3%
    const enough = await seedPrompt();
    await answeredAs(enough, SPREAD, SPREAD_UNLISTED);
    await answered(enough, null, 5, { verified: false });
    // and would carry 199 verified answers over the floor
    const short = await seedPrompt({ question: "Name another cat meme" });
    await answeredAs(short, SPREAD, SPREAD_UNLISTED - 1);
    await answered(short, null, 5, { verified: false });

    await retierPrompts();

    expect(await tiersOf(enough)).toEqual(SPREAD_TIERS);
    expect(await tiersOf(short)).toEqual(WRONG);
  });

  it("counts no answer of a game-banned account", async () => {
    // counted, the five would make 205 and drop Nyan Cat's 6 below 3%
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    await answered(prompt, null, 5, { gameBan: true });

    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS);
  });

  it("still counts in the total what was answered with an answer since removed", async () => {
    // without Grumpy Cat's 70 the 130 left would be under the floor
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    prompt.answers.pull(prompt.answers[0]._id);
    await prompt.save();

    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS.slice(1));
  });

  it("reads of each account only whether it is verified and banned", async () => {
    const prompt = await seedPrompt();
    await answered(prompt, null, 1);
    const read = vi.spyOn(CrowdAnswer, "aggregate");

    await retierPrompts();
    const [stages] = read.mock.calls[0];
    const joined = stages.findIndex((stage) => stage.$lookup) + 1;
    const [row] = await CrowdAnswer.aggregate(stages.slice(0, joined));

    expect(row.account).toEqual([{ verified: true, gameBan: false }]);
  });
});

describe("what the re-tiering writes", () => {
  it("leaves a retired prompt alone", async () => {
    const prompt = await seedPrompt({ retired: true });
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);

    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(WRONG);
  });

  it("leaves a prompt that is not approved alone", async () => {
    const prompt = await seedPrompt({ approved: false });
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);

    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(WRONG);
  });

  it("writes nothing when run again with the same answers", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    await retierPrompts();
    const writes = vi.spyOn(Prompt, "updateOne");

    expect(await retierPrompts()).toBe(0);
    expect(writes).not.toHaveBeenCalled();
    expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS);
  });

  it("keeps the changes an editor saves while the answers are counted", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    const count = CrowdAnswer.aggregate.bind(CrowdAnswer);
    vi.spyOn(CrowdAnswer, "aggregate").mockImplementationOnce(
      async (stages) => {
        const rows = await count(stages);
        const edited = await Prompt.findById(prompt._id);
        edited.answers[0].name = "Tardar Sauce";
        edited.answers.pull(edited.answers[1]._id);
        edited.answers.push({ name: "Cat Bread", tier: "rare" });
        await edited.save();
        return rows;
      }
    );

    await retierPrompts();

    const { answers } = await Prompt.findById(prompt._id).lean();
    expect(answers.map(({ name, tier }) => [name, tier])).toEqual([
      ["Tardar Sauce", "common"],
      ["Nyan Cat", "rare"],
      ["Pusheen", "super_rare"],
      ["Maru", "krillion"],
      ["Cat Bread", "rare"]
    ]);
  });

  it("finishes on the next run what a failed run left", async () => {
    const prompts = [
      await seedPrompt(),
      await seedPrompt({ question: "Name another cat meme" })
    ];
    for (const prompt of prompts) {
      await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    }
    const write = Prompt.updateOne.bind(Prompt);
    vi.spyOn(Prompt, "updateOne")
      .mockImplementationOnce((...args) => write(...args))
      .mockRejectedValueOnce(new Error("connection lost"));

    await expect(retierPrompts()).rejects.toThrow("connection lost");
    expect(await retierPrompts()).toBe(1);

    for (const prompt of prompts) {
      expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS);
    }
  });

  it("makes an answer added after the accounts answered krillion", async () => {
    // the 101 unlisted answers may well have been this one: none of them counts for it
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    prompt.answers.push({ name: "Cat Bread", tier: "common" });
    await prompt.save();

    await retierPrompts();

    expect((await tiersOf(prompt))[5]).toBe("krillion");
  });

  it("keeps the counts of an answer the editor renamed", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);
    prompt.answers[0].name = "Tardar Sauce";
    await prompt.save();

    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS);
  });

  it("counts an account once however many matches it answers the prompt in", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED - 1);
    await User.create({
      username: "regular",
      email: "regular@example.test",
      password: "not a sign-in",
      verified: true
    });
    const closedRound = {
      gameState: {
        promptDocs: [prompt.toObject()],
        round: 1,
        answers: { regular: { option: "Grumpy Cat" } }
      },
      players: { regular: {} }
    };
    for (let match = 0; match < 50; match++) {
      await recordCrowdAnswers(closedRound, new Date());
    }

    // 199 others and this account once are 200; counted 50 times, Nyan Cat's 6 would be under 3%
    await retierPrompts();

    expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS);
  });

  it("leaves the tiers of a match already started", async () => {
    await Promise.all(
      [1, 2, 3].map((n) => seedPrompt({ question: `Cat meme ${n}` }))
    );
    const lobby = await createLobby({
      type: "versus-knowledge",
      settings: { ruleset: "rarehunt" }
    });
    await lobby.start();
    const [drawn] = (await lobby.document()).gameState.promptDocs;
    await answeredAs(drawn, SPREAD, SPREAD_UNLISTED);

    await retierPrompts();
    for (const player of lobby.players) await lobby.submit(player, "Maru");
    await lobby.lockAll();

    // Maru was common (10 points) when the match started and is krillion (200) now
    expect((await tiersOf(drawn))[4]).toBe("krillion");
    const { playerStates } = (await lobby.document()).gameState;
    expect(Object.values(playerStates).map((p) => p.score)).toEqual([10, 10]);
  });
});

describe("the scheduled jobs", () => {
  it("re-tier once a day at 00:10 UTC", async () => {
    const prompt = await seedPrompt();
    await answeredAs(prompt, SPREAD, SPREAD_UNLISTED);

    runSchedulers();
    const daily = jobs.filter((job) => job.when === "10 0 * * *");
    for (const job of daily) await job.run();

    expect(daily.map((job) => job.options)).toEqual([{ timezone: "UTC" }]);
    expect(await tiersOf(prompt)).toEqual(SPREAD_TIERS);
  });
});

describe("an answer's tier from its share of the counted answers", () => {
  it("is common at 20%, uncommon from 8%, rare from 3%, super rare from 1% and krillion below", () => {
    // 35%, 10%, 3%, 1% and 0.5% of 200
    expect(tiersFromCounts([70, 20, 6, 2, 1], 200, RETIER_SHARE)).toEqual([
      "common",
      "uncommon",
      "rare",
      "super_rare",
      "krillion"
    ]);
  });

  it("puts a count on a boundary in the higher tier and one below it in the lower", () => {
    // 40, 16, 6 and 2 of 200 are exactly 20%, 8%, 3% and 1%
    expect(tiersFromCounts([40, 39, 16, 15], 200, RETIER_SHARE)).toEqual([
      "common",
      "uncommon",
      "uncommon",
      "rare"
    ]);
    expect(tiersFromCounts([6, 5, 2, 1], 200, RETIER_SHARE)).toEqual([
      "rare",
      "super_rare",
      "super_rare",
      "krillion"
    ]);
  });

  it("is common for a given answer when the total is 0", () => {
    expect(tiersFromCounts([1], 0, RETIER_SHARE)).toEqual(["common"]);
  });

  it("finds the tiers by their percentages, however the shares are listed", () => {
    const listed = { super_rare: 1, common: 20, rare: 3, uncommon: 8 };

    expect(tiersFromCounts(SPREAD, 200, listed)).toEqual(SPREAD_TIERS);
  });

  it("is krillion for an answer nobody gave, even with nothing counted", () => {
    expect(tiersFromCounts([0], 200, RETIER_SHARE)).toEqual(["krillion"]);
    expect(tiersFromCounts([0], 0, RETIER_SHARE)).toEqual(["krillion"]);
  });
});

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AnswerName from "../models/AnswerName.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { seedQuestions } from "../scripts/seed.js";
import { loadQuestions } from "../scripts/seed-e2e.js";
import classic from "../questiondata/ClassicQuestions.json" with { type: "json" };
import classicTests from "../questiondata/ClassicQuestionsTests.json" with { type: "json" };
import knowledge from "../questiondata/KnowledgeQuestions.json" with { type: "json" };
import knowledgeTests from "../questiondata/KnowledgeQuestionsTests.json" with { type: "json" };

// The names in questiondata/banks/, which these tests stand in for; null: there is no such folder.
const banks = vi.hoisted(() => ({ files: null }));
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal();
  const isBanks = (path) => String(path).endsWith("banks");
  return {
    ...fs,
    existsSync: (path) =>
      isBanks(path) ? banks.files !== null : fs.existsSync(path),
    readdirSync: (path, ...rest) =>
      isBanks(path) ? banks.files : fs.readdirSync(path, ...rest)
  };
});
// Relative to the banks folder.
const SAMPLE = "../../scripts/fixtures/bank-sample.json";
const BAD = "../../scripts/fixtures/bank-bad-record.json";

beforeEach(() => {
  banks.files = null;
});

const counts = async () => [
  await ClassicQuestion.countDocuments(),
  await KnowledgeQuestion.countDocuments()
];
const WITHOUT_BANKS = [
  classic.length + classicTests.length,
  knowledge.length + knowledgeTests.length
];

const script = fileURLToPath(new URL("../scripts/seed.js", import.meta.url));

describe("the development seed", () => {
  it("replaces both banks and builds the answer names", async () => {
    await KnowledgeQuestion.create({
      question: "Stored before the seed?",
      correctOption: "Yes",
      difficulty: 1
    });

    await seedQuestions();

    expect(await ClassicQuestion.countDocuments()).toBeGreaterThan(0);
    expect(await KnowledgeQuestion.countDocuments()).toBeGreaterThan(0);
    expect(
      await KnowledgeQuestion.exists({ question: "Stored before the seed?" })
    ).toBeNull();
    expect(await AnswerName.countDocuments()).toBeGreaterThan(0);
  });

  it.each([
    ["no banks folder", null],
    ["an empty banks folder", []]
  ])("loads only the two question files with %s", async (_name, files) => {
    banks.files = files;

    await seedQuestions();

    expect(await counts()).toEqual(WITHOUT_BANKS);
  });

  it("adds the questions of the JSON files in the banks folder", async () => {
    banks.files = [SAMPLE, "notes.md"];

    await seedQuestions();

    const [classicCount, knowledgeCount] = WITHOUT_BANKS;
    expect(await counts()).toEqual([classicCount + 6, knowledgeCount]);
    expect(
      await ClassicQuestion.countDocuments({ category: "Bank Sample" })
    ).toBe(6);
  });

  it("leaves the banks folder out of the browser test seed", async () => {
    banks.files = [BAD];

    await loadQuestions();

    expect(await ClassicQuestion.distinct("category")).toContain("Bank Sample");
    expect(
      await ClassicQuestion.countDocuments({ category: "Bank Sample" })
    ).toBe(6);
  });

  it("deletes nothing when a bank file has a bad record", async () => {
    await KnowledgeQuestion.create({
      question: "Stored before the seed?",
      correctOption: "Yes",
      difficulty: 1
    });
    banks.files = [SAMPLE, BAD];

    await expect(seedQuestions()).rejects.toThrow("record 2, correctOption");

    expect(await counts()).toEqual([0, 1]);
  });

  it.each(["production", "e2e"])(
    "refuses to run with NODE_ENV=%s, before it connects",
    (NODE_ENV) => {
      const child = spawnSync(process.execPath, [script], {
        env: {
          ...process.env,
          NODE_ENV,
          // Nothing listens on port 1.
          CONNECTION_STRING: "mongodb://127.0.0.1:1/"
        },
        encoding: "utf8",
        timeout: 30_000
      });

      expect(child.status).toBe(1);
      expect(child.stderr).toContain("NODE_ENV=development");
    }
  );
});

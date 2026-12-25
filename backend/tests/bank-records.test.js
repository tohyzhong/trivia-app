import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import {
  readBankFile,
  validateBankFile,
  validateBankRecord
} from "../utils/bankRecord.js";
import sample from "../scripts/fixtures/bank-sample.json" with { type: "json" };
import { clearCategoryCache } from "../utils/categories.js";
import { stateOf, until } from "./helpers/clockFixtures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

const record = (changes) => ({
  question: "Which planet is called the Red Planet?",
  options: ["Venus", "Mars", "Jupiter", "Saturn"],
  correctOption: 2,
  explanation:
    "Iron oxide makes Mars red. [Source: Wikipedia](https://en.wikipedia.org/wiki/Mars)",
  category: "Bank Sample",
  difficulty: 1,
  ...changes
});

const accepted = (changes) => validateBankRecord(record(changes)).success;

describe("a bank record", () => {
  it("is accepted with a fact field, which is not kept", () => {
    const { success, data } = validateBankRecord(record({ fact: 12 }));

    expect(success).toBe(true);
    expect(data).toEqual(record());
  });

  it("may have a question of 140 characters", () => {
    expect(accepted({ question: "a".repeat(140) })).toBe(true);
  });

  it("may have difficulty 3", () => {
    expect(accepted({ difficulty: 3 })).toBe(true);
  });

  it("may have an explanation of 500 characters that ends in a link", () => {
    const link = "[x](https://a.b/c)";
    const explanation = "a".repeat(500 - link.length) + link;

    expect(explanation).toHaveLength(500);
    expect(accepted({ explanation })).toBe(true);
  });

  // The ligature is one character as typed and two once normalised.
  it("is refused with a question of 141 characters after normalisation", () => {
    expect(accepted({ question: `${"a".repeat(139)}\uFB01` })).toBe(false);
  });

  it.each([
    ["a question of 141 characters", { question: "a".repeat(141) }],
    ["3 options", { options: ["Venus", "Mars", "Jupiter"] }],
    ["an empty option", { options: ["Venus", " ", "Jupiter", "Saturn"] }],
    ["correct option 0", { correctOption: 0 }],
    ["correct option 5", { correctOption: 5 }],
    ["correct option 1.5", { correctOption: 1.5 }],
    ["difficulty 0", { difficulty: 0 }],
    ["difficulty 4", { difficulty: 4 }],
    ["an explanation of 501 characters", { explanation: "a".repeat(501) }],
    ["no category", { category: undefined }]
  ])("is refused with %s", (_name, changes) => {
    expect(accepted(changes)).toBe(false);
  });

  it.each([
    ["a pictograph", "Which planet is red? \u{1F680}"],
    ["a text-style symbol", "Which planet is red? \u2764"],
    ["a flag", "Which flag is this? \u{1F1EB}\u{1F1F7}"],
    ["a keycap", "Is the answer 1\uFE0F\u20E3?"]
  ])("is refused when its question holds %s", (_name, question) => {
    expect(accepted({ question })).toBe(false);
  });

  it("may name a product with a trade mark sign and open an explanation with an emoji", () => {
    expect(
      accepted({
        question: "Which company makes Lego\u00AE bricks, item #1\u2122?",
        explanation: `\u{1F3AC} ${record().explanation}`
      })
    ).toBe(true);
  });

  it.each([
    ["the same option twice", ["Venus", "Mars", "Mars", "Saturn"]],
    ["options that differ only in case", ["Venus", "Mars", "MARS", "Saturn"]]
  ])("is refused with %s", (_name, options) => {
    expect(accepted({ options })).toBe(false);
  });

  it.each(["Community", "community", "COMMUNITY"])(
    "is refused under the category %s, the name of players' own questions",
    (category) => {
      const { success, error } = validateBankRecord(record({ category }));

      expect(success).toBe(false);
      expect(error.issues[0].message).toContain("players' own questions");
    }
  );

  it.each([
    ["a right-to-left override in its question", { question: "Red\u202E?" }],
    ["a zero-width space in its question", { question: "Re\u200Bd?" }],
    ["a line break in its question", { question: "Which\nplanet?" }],
    [
      "a tab in an option",
      { options: ["Venus", "Ma\trs", "Jupiter", "Saturn"] }
    ],
    [
      "a zero-width joiner in an option",
      { options: ["Venus", "Ma\u200Drs", "Jupiter", "Saturn"] }
    ],
    [
      "a right-to-left override in its explanation",
      { explanation: `\u202E${record().explanation}` }
    ],
    [
      "a tab in its explanation",
      { explanation: `Red.\t${record().explanation}` }
    ]
  ])("is refused with %s", (_name, changes) => {
    expect(accepted(changes)).toBe(false);
  });

  it.each([
    ["a right-to-left override", "Bank\u202ESample"],
    ["a zero-width space", "Bank\u200BSample"],
    ["a line break", "Bank\nSample"]
  ])("is refused with %s in its category", (_name, category) => {
    expect(accepted({ category })).toBe(false);
  });

  it("may have a category with a space, a digit and an accent", () => {
    expect(accepted({ category: "Caf\u00E9 2000s" })).toBe(true);
  });

  it("may break its explanation over two lines", () => {
    const explanation = `Mars.\n${record().explanation}`;

    expect(accepted({ explanation })).toBe(true);
  });

  it("may end in a link whose address holds parentheses", () => {
    const explanation =
      "Faker plays for T1. [Source: Wikipedia](https://en.wikipedia.org/wiki/Faker_(gamer))";

    expect(accepted({ explanation })).toBe(true);
  });

  it.each([
    ["no link", "Iron oxide makes Mars red."],
    ["a link that is not closed", "[x](https://a.b/c"],
    ["text after the link", "[x](https://a.b/c) Read more."],
    ["a second bracket after the link", "[x](https://a.b/c) (archived)"],
    ["an address with an unclosed parenthesis", "[x](https://a.b/c_(d)"],
    [
      "an address closing a parenthesis it never opened",
      "[x](https://a.b/c)d)"
    ],
    ["a space in the address", "[x](https://a.b/c d)"],
    ["no address", "[x](https://)"],
    ["no link text", "Source: [](https://a.b/c)"],
    ["no opening square bracket", "Source](https://a.b/c)"],
    ["an http address", "[x](http://a.b/c)"],
    ["a broken second link", "[a](https://x.com) text](https://y.com)"],
    ["a blank link text", "[ ](https://a.b/c)"],
    ["link text that starts with a space", "[ x](https://a.b/c)"]
  ])("is refused when its explanation has %s", (_name, explanation) => {
    expect(accepted({ explanation })).toBe(false);
  });
});

// One record per entry of `positions`, so positions [1, 1, 2] is three questions.
const bank = (positions) =>
  positions.map((correctOption, i) =>
    record({ question: `Question ${i}?`, correctOption })
  );

// `counts[0]` questions whose answer is option 1, then `counts[1]` with option 2, and so on.
const spread = (...counts) =>
  bank(counts.flatMap((count, i) => Array(count).fill(i + 1)));

describe("a bank file", () => {
  it("is accepted as the six questions of the sample, without their fact rows", () => {
    const { data } = validateBankFile(sample);

    expect(data).toHaveLength(6);
    expect(data.filter((question) => "fact" in question)).toEqual([]);
  });

  it.each([
    ["40 questions with each position at 25%", spread(10, 10, 10, 10)],
    ["positions at exactly 30% and 20%", spread(12, 12, 8, 8)],
    ["39 questions that all have one position", spread(39)]
  ])("is accepted with %s", (_name, records) => {
    expect(validateBankFile(records).data).toHaveLength(records.length);
  });

  it.each([
    ["a position above 30%", spread(13, 11, 8, 8)],
    ["a position below 20%", spread(11, 11, 11, 7)],
    ["no list of records", { question: "Which?" }],
    [
      "the same question twice, in another case",
      [record(), record({ question: record().question.toUpperCase() })]
    ],
    ["one invalid record", [record(), record({ question: "?", options: [] })]]
  ])("is refused with %s", (_name, records) => {
    const { data, problems } = validateBankFile(records);

    expect(data).toBeUndefined();
    expect(problems).not.toHaveLength(0);
  });

  it("names the record and the field of each problem", () => {
    const { problems } = validateBankFile([
      record(),
      record({ difficulty: 4 })
    ]);

    expect(problems).toContainEqual(
      expect.stringMatching(/^record 2, difficulty: /)
    );
  });
});

const inBackend = (path) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));
const SCRIPT = inBackend("scripts/import-bank.js");
const SAMPLE = inBackend("scripts/fixtures/bank-sample.json");

// Runs the script as an operator does, against the test server. The database is the one named by
// NODE_ENV, which by default is the one this file is connected to.
function runImport(args, env = {}) {
  const { host, port, name } = mongoose.connection;
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    // A folder without a .env file, so only the variables given here count.
    cwd: tmpdir(),
    env: {
      ...process.env,
      CONNECTION_STRING: `mongodb://${host}:${port}/`,
      NODE_ENV: name,
      ...env
    },
    encoding: "utf8",
    timeout: 30_000
  });
}

// Absent until a bank is added to the repository; the sample keeps the test from passing on nothing.
const BANKS = join(fileURLToPath(import.meta.url), "../../questiondata/banks");
const bankFiles = existsSync(BANKS)
  ? readdirSync(BANKS).filter((name) => name.endsWith(".json"))
  : [];

describe("the bank files", () => {
  it.each([SAMPLE, ...bankFiles.map((name) => join(BANKS, name))])(
    "meet the rules: %s",
    async (file) => {
      await expect(readBankFile(file)).resolves.not.toHaveLength(0);
    }
  );
});

const stored = () => ClassicQuestion.collection.find().toArray();

describe("import-bank.js", () => {
  it("inserts the file into the database it names, and nothing on a second run", async () => {
    const first = runImport([SAMPLE]);
    const second = runImport([SAMPLE]);

    expect(first.stdout).toContain(`Database: ${mongoose.connection.name}`);
    expect(first.stdout).toContain("6 of 6 questions inserted");
    expect(second.stdout).toContain("0 of 6 questions inserted");
    expect([first.status, second.status]).toEqual([0, 0]);
    const questions = await stored();
    expect(questions).toHaveLength(6);
    // Unset, not true: a question without the field is playable, as the seeded ones are.
    expect(questions.filter((question) => "approved" in question)).toEqual([]);
  });

  it("leaves a stored question, its statistics and a community question as they are", async () => {
    const community = await ClassicQuestion.create(
      record({ category: "Community", approved: false, createdBy: "a_player" })
    );
    runImport([SAMPLE]);
    // The sample holds difficulties 1 and 2 only, so 3 stands for a moderator's change.
    await ClassicQuestion.updateOne(
      { category: "Bank Sample" },
      { $set: { difficulty: 3, "stats.answered": 7 } }
    );

    expect(runImport([SAMPLE]).status).toBe(0);

    const changed = { difficulty: 3, "stats.answered": 7 };
    expect(await ClassicQuestion.countDocuments(changed)).toBe(1);
    expect(await ClassicQuestion.exists({ _id: community._id })).not.toBeNull();
    expect(await ClassicQuestion.countDocuments()).toBe(7);
  });

  it("writes nothing from a file with one bad record", async () => {
    const run = runImport([inBackend("scripts/fixtures/bank-bad-record.json")]);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("record 2, correctOption");
    expect(await stored()).toEqual([]);
  });

  it("in production writes nothing unless the database name is confirmed", async () => {
    const production = mongoose.connection.useDb("production");
    const run = (...args) =>
      runImport([SAMPLE, ...args], { NODE_ENV: "production" });

    const unconfirmed = run();
    const misnamed = run("--confirm", "prod");

    expect([unconfirmed.status, misnamed.status]).toEqual([1, 1]);
    expect(unconfirmed.stdout).toContain("Database: production");
    expect(unconfirmed.stderr).toContain("--confirm production");
    expect(await production.db.listCollections().toArray()).toEqual([]);

    expect(run("--confirm", "production").status).toBe(0);
    expect(
      await production.db.collection("classicquestions").countDocuments()
    ).toBe(6);
    await production.dropDatabase();
  });

  it("with --dry-run says what it would add and writes nothing", async () => {
    const before = runImport([SAMPLE, "--dry-run"]);

    expect(before.stdout).toContain("6 of 6 questions would be inserted");
    expect(await stored()).toEqual([]);

    await ClassicQuestion.create(validateBankFile(sample).data.slice(0, 2));
    expect(runImport([SAMPLE, "--dry-run"]).stdout).toContain(
      "4 of 6 questions would be inserted"
    );
    expect(await stored()).toHaveLength(2);
  });

  it.each([
    ["no CONNECTION_STRING", [SAMPLE], { CONNECTION_STRING: "" }],
    ["no NODE_ENV", [SAMPLE], { NODE_ENV: "" }],
    ["a mistyped option", [SAMPLE, "--dryrun"], {}],
    ["no file", [], {}],
    ["two files", [SAMPLE, SAMPLE], {}]
  ])(
    "refuses to run with %s, saying what it needs",
    async (_name, args, env) => {
      const run = runImport(args, env);

      expect(run.status).toBe(1);
      expect(run.stderr).toMatch(/Usage: |Unknown option/);
      expect(await stored()).toEqual([]);
    }
  );
});

describe("an imported bank", () => {
  it("is a category a lobby lists, takes and plays a round of", async () => {
    const { username } = await createUser();
    const cookie = await loginAs(request, { username });
    const categories = async () =>
      (await request.get("/api/lobby/check").set("Cookie", cookie)).body
        .categories;
    expect(await categories()).not.toContain("Bank Sample");

    runImport([SAMPLE]);
    clearCategoryCache();

    expect(await categories()).toContain("Bank Sample");
    const lobby = await createLobby({
      settings: { categories: ["Bank Sample"] }
    });
    await lobby.start();
    expect((await stateOf(lobby)).question.category).toBe("Bank Sample");
    for (const player of lobby.players) await lobby.answerAndLock(player);
    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
  });
});

import { describe, expect, it, vi } from "vitest";
import { buildAnswerNames } from "../game/answerNames.js";
import { suggestAnswerNames } from "../game/answerSearch.js";
import { dayOf, ensurePuzzle } from "../game/daily.js";
import DailyAttempt from "../models/DailyAttempt.js";
import DailyPuzzle from "../models/DailyPuzzle.js";
import { E2E_STAFF_MFA_SECRET } from "../scripts/e2eStaffSecret.js";
import {
  e2eDatabaseUri,
  loadQuestions,
  secondFactorOf,
  seedPastDay
} from "../scripts/seed-e2e.js";
import { decryptSecret } from "../utils/mfaCrypto.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";
import { keysOf, signalsOf } from "./helpers/corpus.js";

describe("secondFactorOf", () => {
  it.each(["admin", "superadmin"])(
    "gives a %s account the shared test secret, encrypted and in force",
    (role) => {
      const { mfa } = secondFactorOf(role);

      expect(mfa.enabled).toBe(true);
      expect(mfa.secret).not.toContain(E2E_STAFF_MFA_SECRET);
      expect(decryptSecret(mfa.secret)).toBe(E2E_STAFF_MFA_SECRET);
    }
  );

  it("gives a user account none", () => {
    expect(secondFactorOf("user")).toEqual({});
  });
});

// The backend builds its database URI as CONNECTION_STRING + NODE_ENV; the seed drops that database.
const guard = (connectionString) =>
  e2eDatabaseUri({ CONNECTION_STRING: connectionString, NODE_ENV: "e2e" });

describe("e2eDatabaseUri", () => {
  it.each([
    ["mongodb://127.0.0.1:27018/", "mongodb://127.0.0.1:27018/e2e"],
    ["mongodb://localhost:27018/", "mongodb://localhost:27018/e2e"]
  ])("accepts %s and returns the e2e database URI", (input, expected) => {
    expect(guard(input)).toBe(expected);
  });

  it.each([
    "mongodb://example.com:27017/",
    "mongodb+srv://cluster.example.com/",
    "mongodb://user@evil.com/",
    "mongodb://127.0.0.1@evil.com/",
    "mongodb://127.0.0.1,evil.com/",
    "mongodb://127.0.0.1.evil.com/",
    "mongodb://127.0.0.1:27018/prod?",
    "mongodb://127.0.0.1:27018/admin",
    "mongodb://127.0.0.1:27018/?authSource=admin",
    "mongodb://127.0.0.1:27018/?directConnection=true",
    "mongodb://127.0.0.1:27018/?replicaSet=rs0",
    "mongodb://127.0.0.1:27018/nested/",
    "not a url",
    ""
  ])("refuses %j", (input) => {
    expect(() => guard(input)).toThrow();
  });

  it("refuses a NODE_ENV other than e2e", () => {
    const env = {
      CONNECTION_STRING: "mongodb://127.0.0.1:27018/",
      NODE_ENV: "development"
    };
    expect(() => e2eDatabaseUri(env)).toThrow();
  });

  it("names only the host in the refusal, never the userinfo or the rest of the URI", () => {
    expect(() => guard("mongodb://admin:hunter2@evil.com:27017/db")).toThrow(
      /evil\.com/
    );
    try {
      guard("mongodb://admin:hunter2@evil.com:27017/db");
    } catch (error) {
      expect(error.message).not.toMatch(/admin|hunter2|\/db|27017/);
    }
  });
});

describe("the seeded question bank", () => {
  // The specs play community Knowledge matches whose answer is "Correct Answer" and pick it from
  // the suggestions, which are made of the approved questions' answers only.
  it("suggests the answer of the community test questions", async () => {
    await loadQuestions();
    await buildAnswerNames();

    expect(await suggestAnswerNames("Corr")).toEqual(["Correct Answer"]);
  });

  it("can make a daily puzzle whose first and fifth stages differ", async () => {
    await loadQuestions();
    const today = dayOf(Date.now());
    // No puzzle is made before the first one's day.
    vi.stubEnv("DAILY_EPOCH", today);

    expect(await ensurePuzzle(today)).not.toBeNull();
    vi.unstubAllEnvs();

    const { stages } = await DailyPuzzle.findOne({ date: today });
    expect(stages[0].equals(stages[4])).toBe(false);
  });

  it("gives the players of the daily journey a solved puzzle of yesterday", async () => {
    await loadQuestions();
    const yesterday = dayOf(Date.now() - 86_400_000);
    vi.stubEnv("DAILY_EPOCH", yesterday);

    await seedPastDay();
    vi.unstubAllEnvs();

    expect((await DailyPuzzle.find().lean()).map((day) => day.date)).toEqual([
      yesterday
    ]);
    const plays = await DailyAttempt.find().sort({ user: 1 }).lean();
    expect(plays.map(({ date, user, status }) => [date, user, status])).toEqual(
      [
        [yesterday, "qaplayer1", "won"],
        [yesterday, "qaplayer2", "won"]
      ]
    );
  });
});

describe("the seeded trending names", () => {
  // Each browser project marks or writes from a name, so each has its own.
  it("lists one new name for each browser project", async () => {
    await loadQuestions();

    const { body } = await request
      .get("/api/admin/trends")
      .set("Cookie", fixtures.admin.cookie);

    expect(body.trends.map(({ name, rank }) => [rank, name])).toEqual([
      [1, "E2E Trend Desktop"],
      [2, "E2E Trend Phone"]
    ]);
  });
});

describe("the seeded corpus signals", () => {
  const found = async (type, format) =>
    (await signalsOf({ type, format })).body.signals;
  const keys = async (type, format) =>
    keysOf(await signalsOf({ type, format }));

  it("raises each type of signal for the dashboard specs", async () => {
    await loadQuestions();

    expect(await keys("difficulty", "classic")).toEqual([
      "difficulty:1",
      "difficulty:5"
    ]);
    expect(await keys("answer-key", "classic")).toEqual(["answer-key"]);
    expect(await keys("unplayed", "classic")).toEqual(["unplayed"]);
    expect(await keys("difficulty", "knowledge")).toEqual([]);
    expect(await keys("answer-key", "knowledge")).toEqual([]);

    const spellings = await found("alias", "knowledge");
    expect(spellings).toHaveLength(3);
    for (const { question } of spellings)
      expect(question).toMatchObject({
        correctOption: "E2E Alias Target",
        difficulty: 1
      });
  });
});

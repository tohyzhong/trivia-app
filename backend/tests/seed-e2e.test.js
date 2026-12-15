import { describe, expect, it } from "vitest";
import { buildAnswerNames } from "../game/answerNames.js";
import { suggestAnswerNames } from "../game/answerSearch.js";
import { E2E_STAFF_MFA_SECRET } from "../scripts/e2eStaffSecret.js";
import {
  e2eDatabaseUri,
  loadQuestions,
  secondFactorOf
} from "../scripts/seed-e2e.js";
import { decryptSecret } from "../utils/mfaCrypto.js";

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
});

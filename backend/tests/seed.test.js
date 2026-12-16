import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import AnswerName from "../models/AnswerName.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { seedQuestions } from "../scripts/seed.js";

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

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";

// Nothing announces that a start has finished its background work, so the bank is watched this long
// after the server says it is listening.
const WATCH_MS = 2000;
const LISTEN_MS = 45_000;

const listening = (child) =>
  new Promise((resolve, reject) => {
    let output = "";
    const read = (chunk) => {
      output += chunk;
      if (output.includes("Server is running")) resolve();
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("exit", () => reject(new Error(`server exited: ${output}`)));
    // Gives up before the test times out, so the caller still stops the server.
    setTimeout(
      () => reject(new Error(`server not listening: ${output}`)),
      LISTEN_MS
    ).unref();
  });

// The values that disappeared from `read()` within the window, or the last one seen.
async function watch(read, expected) {
  const end = Date.now() + WATCH_MS;
  let seen = await read();
  while (seen === expected && Date.now() < end) seen = await read();
  return seen;
}

describe("a server start", () => {
  it(
    "keeps the stored questions, in development too",
    { timeout: 60_000 },
    async () => {
      const { host, port } = mongoose.connection;
      // The child opens CONNECTION_STRING + NODE_ENV.
      const bank = mongoose.connection.useDb("development");
      const questions = bank.model(
        KnowledgeQuestion.modelName,
        KnowledgeQuestion.schema
      );
      await questions.create({
        question: "Which community question survives a restart?",
        correctOption: "This one",
        difficulty: 1,
        approved: false,
        createdBy: "contributor"
      });

      const child = spawn(
        process.execPath,
        [fileURLToPath(new URL("../index.js", import.meta.url))],
        {
          cwd: fileURLToPath(new URL("..", import.meta.url)),
          env: {
            ...process.env,
            CONNECTION_STRING: `mongodb://${host}:${port}/`,
            NODE_ENV: "development",
            PORT: "0",
            // A developer's .env must not add keys to the run (dotenv never overrides a set value).
            JWT_SECRETS: "",
            JWT_SECRET: "a-secret-of-at-least-thirty-two-bytes"
          }
        }
      );
      try {
        await listening(child);

        const stored = () =>
          questions.countDocuments({ createdBy: "contributor" });
        expect(await watch(stored, 1)).toBe(1);
        expect(await questions.countDocuments()).toBe(1);
      } finally {
        child.kill();
        await bank.dropDatabase();
      }
    }
  );
});

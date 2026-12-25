// Replaces both question banks of a development database with the files in questiondata/, bank
// files in questiondata/banks/ included, and rebuilds the answer names. Everything stored in the
// banks, players' submissions included, is lost:
//   npm run seed
// Env: CONNECTION_STRING and NODE_ENV=development, joined into the database address as the server does.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { buildAnswerNames } from "../game/answerNames.js";
import { readBankFile } from "../utils/bankRecord.js";
import { isMain } from "./isMain.js";
import classic from "../questiondata/ClassicQuestions.json" with { type: "json" };
import classicTests from "../questiondata/ClassicQuestionsTests.json" with { type: "json" };
import knowledge from "../questiondata/KnowledgeQuestions.json" with { type: "json" };
import knowledgeTests from "../questiondata/KnowledgeQuestionsTests.json" with { type: "json" };

const BANKS = join(fileURLToPath(import.meta.url), "../../questiondata/banks");

async function readBanks() {
  if (!existsSync(BANKS)) return [];
  const names = readdirSync(BANKS).filter((name) => name.endsWith(".json"));
  const files = names.map((name) => readBankFile(join(BANKS, name)));
  return (await Promise.all(files)).flat();
}

/** `banks: false` leaves the bank files out, for a database that tests count on. */
export async function seedQuestions({ banks = true } = {}) {
  // Read first: a bad bank file stops the seed before anything is deleted.
  const bankQuestions = banks ? await readBanks() : [];
  await ClassicQuestion.deleteMany();
  await KnowledgeQuestion.deleteMany();
  console.log("Questions cleared.");

  await ClassicQuestion.insertMany(classic);
  await ClassicQuestion.insertMany(classicTests);
  await ClassicQuestion.insertMany(bankQuestions);
  await KnowledgeQuestion.insertMany(knowledge);
  await KnowledgeQuestion.insertMany(knowledgeTests);
  console.log("Questions added.");

  await buildAnswerNames();
  console.log("Answer names built.");
}

async function main() {
  dotenv.config();
  if (process.env.NODE_ENV !== "development")
    throw new Error("seed only replaces the banks when NODE_ENV=development");
  await mongoose.connect(
    `${process.env.CONNECTION_STRING}${process.env.NODE_ENV}`
  );
  try {
    await seedQuestions();
  } finally {
    await mongoose.disconnect();
  }
}

if (isMain(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

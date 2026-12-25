// Adds the questions of one bank file to the question bank and never changes a stored one:
//   node scripts/import-bank.js <file> [--dry-run] [--confirm <database name>]
// Env: CONNECTION_STRING and NODE_ENV, joined into the database address as the server does.
// With NODE_ENV=production it writes only when --confirm names the database it prints.
// Safe to run again: stored questions are left alone, and a run that stopped halfway is completed.
// Run one at a time: nothing in the database stops two runs from inserting the same question twice.
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import mongoose from "mongoose";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { readBankFile } from "../utils/bankRecord.js";
import { isMain } from "./isMain.js";

const USAGE =
  "Usage: import-bank.js <file> [--dry-run] [--confirm <database name>], with CONNECTION_STRING and NODE_ENV set.";

const sameQuestion = ({ question, category }) => ({ question, category });

async function addMissing(questions) {
  const { upsertedCount } = await ClassicQuestion.bulkWrite(
    questions.map((question) => ({
      updateOne: {
        filter: sameQuestion(question),
        update: { $setOnInsert: question },
        upsert: true
      }
    }))
  );
  return upsertedCount;
}

async function countMissing(questions) {
  const found = await Promise.all(
    questions.map((q) => ClassicQuestion.exists(sameQuestion(q)))
  );
  return found.filter((match) => !match).length;
}

async function main() {
  dotenv.config({ quiet: true });
  // parseArgs refuses an option it does not know, so a mistyped one never runs an import.
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      confirm: { type: "string" }
    }
  });
  const { CONNECTION_STRING, NODE_ENV } = process.env;
  if (positionals.length !== 1 || !CONNECTION_STRING || !NODE_ENV)
    throw new Error(USAGE);
  const questions = await readBankFile(positionals[0]);
  const address = `${CONNECTION_STRING}${NODE_ENV}`;
  const database = new mongoose.mongo.MongoClient(address).db().databaseName;
  console.log(`Database: ${database}`);
  if (NODE_ENV === "production" && values.confirm !== database)
    throw new Error(
      `Nothing written. To write to production, add --confirm ${database}`
    );

  // The script only adds questions: connecting must not create collections or indexes.
  await mongoose.connect(address, { autoCreate: false, autoIndex: false });
  try {
    const of = `of ${questions.length} questions`;
    if (values["dry-run"])
      console.log(
        `${await countMissing(questions)} ${of} would be inserted (dry run).`
      );
    else console.log(`${await addMissing(questions)} ${of} inserted.`);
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

// Rebuilds the searchable answer names from the live knowledge questions. Safe to run again: the
// result depends only on the questions. Run by hand after a bulk change of the question bank:
//   node backend/scripts/build-answer-names.js
// Env: CONNECTION_STRING and NODE_ENV, joined into the database address as the server does.
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { buildAnswerNames } from "../game/answerNames.js";

async function main() {
  dotenv.config();
  await mongoose.connect(
    `${process.env.CONNECTION_STRING}${process.env.NODE_ENV}`
  );
  try {
    console.log(`built ${await buildAnswerNames()} answer names`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

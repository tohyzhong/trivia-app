// One-off: moves every old `currency` balance into the bought coins and drops the field.
// Each profile changes in one update, and a profile without the field is not touched, so it is
// safe to stop and to run again.
// Deploy order:
//   1. Every instance runs the code that reads all three fields.
//   2. After the last older instance has stopped, run this once, and again if an older instance
//      wrote `currency` after the run:
//        node backend/scripts/split-currency.js
//   3. A later clean-up drops the reading of `currency`.
// Env: CONNECTION_STRING and NODE_ENV, joined into the database address as the server does.
import dotenv from "dotenv";
import mongoose from "mongoose";
import { FOLD_STAGES } from "../game/wallet.js";
import Profile from "../models/Profile.js";
import { isMain } from "./isMain.js";

/** @returns {Promise<{ modified: number }>} how many profiles were changed */
export async function splitCurrency() {
  const { modifiedCount } = await Profile.collection.updateMany(
    { currency: { $exists: true } },
    FOLD_STAGES
  );
  return { modified: modifiedCount };
}

async function main() {
  dotenv.config();
  const { CONNECTION_STRING, NODE_ENV } = process.env;
  if (!CONNECTION_STRING || !NODE_ENV)
    throw new Error("CONNECTION_STRING and NODE_ENV must both be set");
  await mongoose.connect(`${CONNECTION_STRING}${NODE_ENV}`);
  try {
    const { modified } = await splitCurrency();
    console.log(`split the balance of ${modified} profiles`);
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

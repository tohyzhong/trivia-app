// One-off: folds the "Overall" leaderboard bucket into the lower-case "overall" bucket.
// Knowledge matches used to count every answer under both names, so "Overall" only ever holds
// correct and total counts that "overall" already has; the larger of the two is kept, never the sum.
// Safe to run again: a bucket with no "Overall" left is not touched.
// Run once the settlement that writes only "overall" is deployed:
//   node backend/scripts/merge-overall-stats.js [--dry-run]
// Env: CONNECTION_STRING and NODE_ENV, joined into the database address as the server does.
import dotenv from "dotenv";
import mongoose from "mongoose";
import Profile from "../models/Profile.js";
import { isMain } from "./isMain.js";

const COUNTERS = ["correct", "total"];

/**
 * Each leaderboard bucket table (one format and mode) that still has an "Overall" bucket.
 * @param {Record<string, Record<string, Record<string, Record<string, number>>>> | null | undefined} leaderboardStats
 */
function* legacyBuckets(leaderboardStats) {
  for (const [format, modes] of Object.entries(leaderboardStats ?? {})) {
    for (const [mode, buckets] of Object.entries(modes ?? {})) {
      if (Object.hasOwn(buckets ?? {}, "Overall")) {
        yield {
          path: `leaderboardStats.${format}.${mode}`,
          legacy: buckets.Overall
        };
      }
    }
  }
}

/**
 * The single update that merges one profile's legacy buckets, or null when it has none.
 * `$max` keeps a counter that was incremented since the profile was read.
 * @param {Parameters<typeof legacyBuckets>[0]} leaderboardStats
 */
export function planMerge(leaderboardStats) {
  /** @type {Record<string, number>} */
  const max = {};
  /** @type {Record<string, "">} */
  const unset = {};
  for (const { path, legacy } of legacyBuckets(leaderboardStats)) {
    unset[`${path}.Overall`] = "";
    for (const counter of COUNTERS) {
      if (typeof legacy?.[counter] === "number") {
        max[`${path}.overall.${counter}`] = legacy[counter];
      }
    }
  }
  if (Object.keys(unset).length === 0) return null;
  return Object.keys(max).length > 0
    ? { $max: max, $unset: unset }
    : { $unset: unset };
}

/**
 * @param {{ dryRun?: boolean }} [options]
 * @returns {Promise<{ scanned: number, merged: number }>}
 */
export async function mergeOverallStats({ dryRun = false } = {}) {
  let scanned = 0;
  let merged = 0;
  const profiles = Profile.collection.find(
    {},
    { projection: { leaderboardStats: 1 } }
  );
  for await (const profile of profiles) {
    scanned += 1;
    const update = planMerge(profile.leaderboardStats);
    if (!update) continue;
    merged += 1;
    if (!dryRun)
      await Profile.collection.updateOne({ _id: profile._id }, update);
  }
  return { scanned, merged };
}

async function main() {
  dotenv.config();
  const dryRun = process.argv.includes("--dry-run");
  const { CONNECTION_STRING, NODE_ENV } = process.env;
  if (!CONNECTION_STRING || !NODE_ENV)
    throw new Error(
      "Set CONNECTION_STRING and NODE_ENV: together they name the database"
    );
  await mongoose.connect(`${CONNECTION_STRING}${NODE_ENV}`);
  try {
    const { scanned, merged } = await mergeOverallStats({ dryRun });
    console.log(
      `${dryRun ? "would merge" : "merged"} ${merged} of ${scanned} profiles`
    );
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

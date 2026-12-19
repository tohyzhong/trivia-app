// Lists usernames and emails that exist more than once when letter case is ignored, as the case-insensitive unique indexes compare them.
// Run before the case-insensitive unique indexes are built: the index build fails while any exist.
//   node backend/scripts/check-case-duplicates.js
// Only reads: it registers no model, so it builds no index and creates no collection.
// Exits 1 when it finds any, 0 when there are none. Each duplicate must be resolved by hand
// (rename or remove one account) before the server starts against that database.
// Env: CONNECTION_STRING and NODE_ENV, joined into the database address as the server does.
import dotenv from "dotenv";
import mongoose from "mongoose";
import { CASE_INSENSITIVE } from "../models/collation.js";
import { isMain } from "./isMain.js";

const FIELDS = ["username", "email"];

/**
 * Groups of values of one field that the case-insensitive indexes treat as the same.
 * @param {import("mongoose").mongo.Collection} collection
 * @returns {Promise<{ field: string, values: string[] }[]>}
 */
export async function findCaseDuplicates(collection) {
  const groups = [];
  for (const field of FIELDS) {
    const found = await collection
      .aggregate(
        [
          { $match: { [field]: { $type: "string" } } },
          {
            $group: {
              _id: `$${field}`,
              values: { $push: `$${field}` }
            }
          },
          { $match: { "values.1": { $exists: true } } },
          { $sort: { _id: 1 } }
          // The index's own collation decides what matches, so the script finds what the build would refuse.
        ],
        { collation: CASE_INSENSITIVE }
      )
      .toArray();
    for (const { values } of found)
      groups.push({ field, values: values.sort() });
  }
  return groups;
}

export async function main() {
  dotenv.config();
  const { CONNECTION_STRING, NODE_ENV } = process.env;
  if (!CONNECTION_STRING || !NODE_ENV)
    throw new Error(
      "Set CONNECTION_STRING and NODE_ENV: together they name the database"
    );
  await mongoose.connect(`${CONNECTION_STRING}${NODE_ENV}`);
  try {
    let duplicates = 0;
    for (const name of ["users", "profiles"]) {
      const groups = await findCaseDuplicates(
        mongoose.connection.collection(name)
      );
      for (const { field, values } of groups)
        console.log(
          `${name}.${field}: ${values.map((v) => JSON.stringify(v)).join(", ")}`
        );
      duplicates += groups.length;
    }
    console.log(`${duplicates} case-duplicate group(s) found`);
    process.exitCode = duplicates ? 1 : 0;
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

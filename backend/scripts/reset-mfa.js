// Removes the second factor of one staff account, for a member who lost both their authenticator
// app and their recovery codes. Only someone with database access (a superadmin or the operator)
// can run it, which is the point: no request to the API can do this. The token version is raised,
// so the account's session cookies are refused on their next request (a socket that is already open
// stays until it reconnects: this script cannot reach the server's sockets), and its next sign-in
// with the password mails a fresh enrolment link to its confirmed address.
// Usage, from backend/: node scripts/reset-mfa.js <username>
// Env: CONNECTION_STRING (ends in "/") and NODE_ENV, as the server reads them; a .env file is loaded.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import User from "../models/User.js";

/** Clears the account's second factor and ends its sessions. False when no such account exists. */
export async function resetMfa(username) {
  const { matchedCount } = await User.updateOne(
    { username },
    { $unset: { mfa: "" }, $inc: { tokenVersion: 1 } }
  );
  return matchedCount === 1;
}

export async function run(username, env) {
  if (!username) throw new Error("Usage: node scripts/reset-mfa.js <username>");
  await mongoose.connect(env.CONNECTION_STRING + env.NODE_ENV, {
    serverSelectionTimeoutMS: 5000
  });
  try {
    if (!(await resetMfa(username)))
      throw new Error("No account has that username.");
    console.log(`Second factor reset for ${username}.`);
  } finally {
    await mongoose.disconnect();
  }
}

// real paths on both sides: a symlink or a drive-letter case change must not turn the script into a no-op
const isMain = (entry) =>
  entry !== undefined &&
  fs.realpathSync.native(entry) ===
    fs.realpathSync.native(fileURLToPath(import.meta.url));

if (isMain(process.argv[1])) {
  dotenv.config();
  run(process.argv[2], process.env).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

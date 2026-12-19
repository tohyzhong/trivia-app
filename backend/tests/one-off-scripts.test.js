import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync, unlinkSync } from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Paths are relative to the package folder, where the suite runs.
const LINK = "node_modules/.cache/one-off-link";
// An empty working folder, so no .env file fills in what a test leaves out.
const CWD = "node_modules/.cache/one-off-cwd";
// Each script with the line it prints after reading an empty database.
const ONE_OFF = [
  ["merge-overall-stats.js", "merged 0 of 0 profiles"],
  ["check-case-duplicates.js", "0 case-duplicate group(s) found"]
];
// `spawnSync` blocks, so no test ends while its child runs: a child still going after this is
// killed, and the test's own limit sits above it so that the child's is the one that applies.
const CHILD_LIMIT_MS = 30_000;
const TEST_LIMIT_MS = CHILD_LIMIT_MS + 5_000;

// `unlinkSync` removes the link itself and never what it points at.
beforeAll(() => {
  mkdirSync("node_modules/.cache/one-off-cwd", { recursive: true });
  if (existsSync("node_modules/.cache/one-off-link"))
    unlinkSync("node_modules/.cache/one-off-link");
  // A junction on Windows (no special rights needed), a symlink elsewhere; the target is read from
  // the link's folder.
  symlinkSync("../../scripts", "node_modules/.cache/one-off-link", "junction");
});
afterAll(() => unlinkSync("node_modules/.cache/one-off-link"));

function run(script, settings) {
  const env = {
    ...process.env,
    CONNECTION_STRING: `mongodb://${mongoose.connection.host}:${mongoose.connection.port}/`,
    NODE_ENV: "one_off?directConnection=true",
    ...settings
  };
  for (const [name, value] of Object.entries(env))
    if (value === undefined) delete env[name];
  return spawnSync(process.execPath, [path.resolve(script)], {
    cwd: CWD,
    env,
    encoding: "utf8",
    timeout: CHILD_LIMIT_MS,
    killSignal: "SIGKILL"
  });
}

describe.each(ONE_OFF)("%s", { timeout: TEST_LIMIT_MS }, (name, summary) => {
  it.each(["NODE_ENV", "CONNECTION_STRING"])(
    "fails and says what to set when %s is unset",
    (setting) => {
      const child = run(`scripts/${name}`, { [setting]: undefined });

      expect(child.stderr).toContain("Set CONNECTION_STRING and NODE_ENV");
      expect(child.status).toBe(1);
      expect(child.stdout).not.toContain(summary);
    }
  );

  it("runs when started through a link to its folder", () => {
    const child = run(`${LINK}/${name}`);

    expect(child.stdout).toContain(summary);
    expect(child.status).toBe(0);
  });
});

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPTS = fileURLToPath(new URL("../scripts", import.meta.url));
// Each script with the line it prints after reading an empty database.
const ONE_OFF = [
  ["merge-overall-stats.js", "merged 0 of 0 profiles"],
  ["check-case-duplicates.js", "0 case-duplicate group(s) found"]
];

// An empty working folder, so no .env file fills in what a test leaves out.
let cwd;
let link;
beforeAll(() => {
  cwd = mkdtempSync(path.join(tmpdir(), "one-off-scripts-"));
  link = path.join(cwd, "linked");
  // A junction on Windows (no special rights needed), a symlink elsewhere.
  symlinkSync(SCRIPTS, link, "junction");
});
afterAll(() => {
  unlinkSync(link);
  rmdirSync(cwd);
});

function run(script, settings) {
  const env = {
    ...process.env,
    CONNECTION_STRING: `mongodb://${mongoose.connection.host}:${mongoose.connection.port}/`,
    NODE_ENV: "one_off?directConnection=true",
    ...settings
  };
  for (const [name, value] of Object.entries(env))
    if (value === undefined) delete env[name];
  return spawnSync(process.execPath, [script], {
    cwd,
    env,
    encoding: "utf8",
    timeout: 30_000
  });
}

describe.each(ONE_OFF)("%s", (name, summary) => {
  it.each(["NODE_ENV", "CONNECTION_STRING"])(
    "fails and says what to set when %s is unset",
    (setting) => {
      const child = run(path.join(SCRIPTS, name), { [setting]: undefined });

      expect(child.stderr).toContain("Set CONNECTION_STRING and NODE_ENV");
      expect(child.status).toBe(1);
      expect(child.stdout).not.toContain(summary);
    }
  );

  it("runs when started through a link to its folder", () => {
    const child = run(path.join(link, name));

    expect(child.stdout).toContain(summary);
    expect(child.status).toBe(0);
  });
});

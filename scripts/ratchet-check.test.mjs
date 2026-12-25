import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findGrowth } from "./ratchet-check.mjs";

const script = fileURLToPath(new URL("ratchet-check.mjs", import.meta.url));
const VITEST = "backend/vitest.config.ts";
const UI = "tests/ui-baseline.json";
const PHONE = "tests/phone-known.json";

const vitest = (lines, branches = 60) =>
  `export default { test: { coverage: { thresholds: { lines: ${lines}, branches: ${branches} } } } };`;
const ui = (pages, spacing = {}) =>
  JSON.stringify({ "desktop-1080": pages, spacing });
const padding = (count, more = {}) => ({
  "desktop-1080:home": { "card-padding": count, ...more }
});
const grew = (file, base, head) =>
  findGrowth({ [file]: base }, { [file]: head });

test("coverage thresholds: lowering or dropping one grows, raising does not", () => {
  assert.equal(grew(VITEST, vitest(50), vitest(49)).length, 1);
  assert.equal(
    grew(VITEST, vitest(50), "export default { test: {} };").length,
    2 // lines and branches both vanish
  );
  assert.deepEqual(grew(VITEST, vitest(50), vitest(51, 70)), []);
});

test("ui baseline: a new page entry grows, a removed one does not", () => {
  const base = ui({ "/": ["axe:label"] });
  assert.equal(
    grew(UI, base, ui({ "/": ["axe:label", "axe:color-contrast"] })).length,
    1
  );
  assert.equal(grew(UI, base, ui({ "/new": ["axe:label"] })).length, 1);
  assert.deepEqual(grew(UI, base, ui({ "/": [] })), []);
});

test("ui baseline: a brand-new screen is accepted, axe entries on it are not", () => {
  const base = ui({ "/": ["axe:label"] }, padding(2));
  // a new page with no entries and a new spacing screen with its stored counts: accepted
  assert.deepEqual(
    grew(
      UI,
      base,
      ui(
        { "/": ["axe:label"], "/results": [] },
        {
          ...padding(2),
          "desktop-1080:results": { "card-padding": 6, "off-scale": 72 }
        }
      )
    ),
    []
  );
  // an axe entry on the new page still fails
  assert.equal(
    grew(
      UI,
      base,
      ui(
        { "/": ["axe:label"], "/results": ["axe:color-contrast"] },
        {
          ...padding(2),
          "desktop-1080:results": { "card-padding": 6, "off-scale": 72 }
        }
      )
    ).length,
    1
  );
  // a higher or new count on a screen the base has still fails
  assert.equal(
    grew(
      UI,
      base,
      ui({}, { ...padding(3), "desktop-1080:results": { "card-padding": 6 } })
    ).length,
    1
  );
});

test("ui baseline: a higher or new spacing count grows, a lower or removed one does not", () => {
  const base = ui({}, padding(2));
  assert.deepEqual(grew(UI, base, base), []);
  assert.equal(grew(UI, base, ui({}, padding(3))).length, 1);
  // a count on a screen the base has never heard of is a new screen's stored counts, accepted
  const withNewScreen = {
    ...padding(2),
    "desktop-1080:results-share": { "text-gap": 1 }
  };
  assert.deepEqual(grew(UI, base, ui({}, withNewScreen)), []);
  assert.equal(grew(UI, base, ui({}, padding(2, { "text-gap": 1 }))).length, 1);
  assert.deepEqual(grew(UI, base, ui({}, padding(1))), []);
  assert.deepEqual(grew(UI, base, ui({})), []);
});

test("phone-known: a new entry grows", () => {
  const known = (...titles) =>
    JSON.stringify(Object.fromEntries(titles.map((t) => [t, {}])));
  assert.equal(grew(PHONE, known("a"), known("a", "b")).length, 1);
  assert.deepEqual(grew(PHONE, known("a", "b"), known("a")), []);
});

test("a file that does not exist on the base is new and accepted", () => {
  assert.deepEqual(findGrowth({ [PHONE]: null }, { [PHONE]: '{"a":{}}' }), []);
});

test("command line compares the working tree with origin/<base>", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ratchet-"));
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args
      ],
      { cwd: dir, stdio: "ignore" }
    );
  const run = (...args) =>
    spawnSync("node", [script, ...args], { cwd: dir, encoding: "utf8" });
  try {
    mkdirSync(path.join(dir, "tests"));
    writeFileSync(path.join(dir, PHONE), '{"a":{}}');
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "base");
    git("update-ref", "refs/remotes/origin/main", "HEAD");

    assert.equal(run("main").status, 0);
    assert.equal(run("nope").status, 2); // no such base: never a silent pass

    writeFileSync(path.join(dir, PHONE), '{"a":{},"b":{}}');
    const result = run("main");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /tests\/phone-known\.json: b/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

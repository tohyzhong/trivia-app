#!/usr/bin/env node
// Ratchet check: the files that record known debt may only shrink relative to the base branch.
// Usage: node scripts/ratchet-check.mjs [base-branch]   (default: $GITHUB_BASE_REF)
// Reads the base version of each file with `git show origin/<base>:<path>`, so fetch the base first.
// A ratchet file that does not exist on the base is new and is accepted as it is.
//   eslint-suppressions.json (frontend, backend)  no new file or rule entry, no higher count
//   eslint-length-caps.json (frontend, backend)   no higher cap, no newly capped file
//   vitest.config.ts (frontend, backend)          no coverage threshold goes down or disappears
//   tests/ui-baseline.json                        no new page entry, no higher or new spacing count
//   tests/phone-known.json                        no new entry
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { grownCounts } from "./ui-audit.mjs";

const SUPPRESSIONS = [
  "frontend/eslint-suppressions.json",
  "backend/eslint-suppressions.json"
];
const LENGTH_CAPS = [
  "frontend/eslint-length-caps.json",
  "backend/eslint-length-caps.json"
];
const VITEST_CONFIGS = [
  "frontend/vitest.config.ts",
  "backend/vitest.config.ts"
];
const UI_BASELINE = "tests/ui-baseline.json";
const PHONE_KNOWN = "tests/phone-known.json";
export const RATCHET_FILES = [
  ...SUPPRESSIONS,
  ...LENGTH_CAPS,
  ...VITEST_CONFIGS,
  UI_BASELINE,
  PHONE_KNOWN
];

function suppressionGrowth(file, base, head) {
  const problems = [];
  for (const [source, rules] of Object.entries(head)) {
    for (const [rule, { count }] of Object.entries(rules)) {
      const before = base[source]?.[rule]?.count ?? 0;
      if (count > before) {
        problems.push(`${file}: ${source} ${rule} ${before} -> ${count}`);
      }
    }
  }
  return problems;
}

function lengthCapGrowth(file, base, head) {
  return Object.entries(head)
    .filter(([source, cap]) => cap > (base[source] ?? 0))
    .map(
      ([source, cap]) => `${file}: ${source} ${base[source] ?? 0} -> ${cap}`
    );
}

function thresholds(text) {
  const block = /thresholds:\s*\{([^}]*)\}/.exec(text)?.[1] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/(\w+):\s*(\d+(?:\.\d+)?)/g)].map(([, key, value]) => [
      key,
      Number(value)
    ])
  );
}

function thresholdDrops(file, base, head) {
  const now = thresholds(head);
  return Object.entries(thresholds(base))
    .filter(([key, before]) => !(now[key] >= before))
    .map(
      ([key, before]) => `${file}: ${key} threshold ${before} -> ${now[key]}`
    );
}

function uiBaselineGrowth(base, head) {
  const { spacing: headSpacing = {}, ...headPages } = head;
  const { spacing: baseSpacing = {}, ...basePages } = base;
  const problems = [];
  for (const [project, pages] of Object.entries(headPages)) {
    for (const [page, entries] of Object.entries(pages)) {
      const known = basePages[project]?.[page] ?? [];
      for (const entry of entries.filter((e) => !known.includes(e))) {
        problems.push(`${UI_BASELINE}: ${project} ${page} ${entry}`);
      }
    }
  }
  for (const g of grownCounts(headSpacing, baseSpacing)) {
    problems.push(
      `${UI_BASELINE}: spacing ${g.screen} ${g.rule} ${g.base} -> ${g.head}`
    );
  }
  return problems;
}

const phoneKnownGrowth = (base, head) =>
  Object.keys(head)
    .filter((title) => !(title in base))
    .map((title) => `${PHONE_KNOWN}: ${title}`);

const jsonCheck = (check) => (file, base, head) =>
  check(file, JSON.parse(base), JSON.parse(head));

const CHECKS = {
  ...Object.fromEntries(
    SUPPRESSIONS.map((file) => [file, jsonCheck(suppressionGrowth)])
  ),
  ...Object.fromEntries(
    LENGTH_CAPS.map((file) => [file, jsonCheck(lengthCapGrowth)])
  ),
  ...Object.fromEntries(VITEST_CONFIGS.map((file) => [file, thresholdDrops])),
  [UI_BASELINE]: jsonCheck((_, base, head) => uiBaselineGrowth(base, head)),
  [PHONE_KNOWN]: jsonCheck((_, base, head) => phoneKnownGrowth(base, head))
};

/** Where the ratchet files of `head` grew relative to `base` (both: path -> text or null). */
export function findGrowth(base, head) {
  return RATCHET_FILES.flatMap((file) =>
    base[file] == null || head[file] == null
      ? []
      : CHECKS[file](file, base[file], head[file])
  );
}

function readAtBase(ref, file) {
  try {
    return execFileSync("git", ["show", `${ref}:${file}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
  } catch {
    return null; // the file does not exist on the base
  }
}

function main(baseBranch) {
  if (!baseBranch) {
    console.error(
      "usage: ratchet-check.mjs <base-branch>  (or set GITHUB_BASE_REF)"
    );
    return 2;
  }
  const ref = `origin/${baseBranch}`;
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", ref], {
      stdio: "ignore"
    });
  } catch {
    // without the base every file would look new and the check would pass for nothing
    console.error(`${ref} not found; fetch the base branch first`);
    return 2;
  }
  const base = Object.fromEntries(
    RATCHET_FILES.map((file) => [file, readAtBase(ref, file)])
  );
  const head = Object.fromEntries(
    RATCHET_FILES.map((file) => [
      file,
      existsSync(file) ? readFileSync(file, "utf8") : null
    ])
  );
  const growth = findGrowth(base, head);
  if (growth.length) {
    console.error(`Ratchet files grew relative to ${ref}:`);
    growth.forEach((line) => console.error(`  ${line}`));
    return 1;
  }
  const compared = RATCHET_FILES.filter(
    (f) => base[f] != null && head[f] != null
  );
  console.log(
    `Ratchets hold against ${ref} (${compared.length} compared, ${RATCHET_FILES.length - compared.length} new or absent on the base).`
  );
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv[2] ?? process.env.GITHUB_BASE_REF);
}

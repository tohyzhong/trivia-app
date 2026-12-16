// The UI baseline file: how the update and generate modes rewrite it after a run.
//
// ui-baseline.json shape: { "<project>": { "<page path>": ["<kind>:<text>", ...] }, "spacing":
// { "<project>:<name>": { "<rule>": <count> } } }, kind being console, pageerror, request, http
// or axe. The baseline may only shrink. UI_BASELINE_MODE:
//   check (default)   fail on page entries missing from the baseline, and on a screen and rule
//                     with more spacing findings than its count
//   update            after a full run, remove baseline entries that no longer occur on the
//                     pages, kinds and screens the run exercised and lower the spacing counts
//                     that fell; never adds or raises
//   generate          after a run, write the page entries from what occurred; the runner
//                     refuses it while the baseline holds entries
// The other modes need UI_SEEN_FILE (set by scripts/e2e-local.sh) and do not fail tests on entries.
import fs from "node:fs";
import path from "node:path";
import * as prettier from "prettier";
import { pruneBaseline } from "../../scripts/ui-audit.mjs";

const BASELINE_FILE = path.join(__dirname, "..", "ui-baseline.json");
export const MODE = process.env.UI_BASELINE_MODE ?? "check";
export const SEEN_FILE = process.env.UI_SEEN_FILE;
const PAGE_KINDS = ["console", "pageerror", "request", "http"];

export const readBaseline = () =>
  fs.existsSync(BASELINE_FILE)
    ? JSON.parse(fs.readFileSync(BASELINE_FILE, "utf8"))
    : {};

const key = (...parts) => JSON.stringify(parts);

function summarise(runs) {
  const occurred = new Set();
  const evaluated = new Set();
  const spacing = { screens: new Set(), findings: [] };
  for (const { project, visited, axe, seen, spacing: audit } of runs) {
    for (const page of visited)
      PAGE_KINDS.forEach((k) => evaluated.add(key(project, page, k)));
    for (const page of axe) evaluated.add(key(project, page, "axe"));
    for (const e of seen)
      occurred.add(key(project, e.page, `${e.kind}:${e.text}`));
    audit.screens.forEach((screen) => spacing.screens.add(screen));
    spacing.findings.push(...audit.findings);
  }
  return { occurred, evaluated, spacing };
}

function generatedPages(occurred) {
  const next = {};
  for (const id of occurred) {
    const [project, page, entry] = JSON.parse(id);
    ((next[project] ??= {})[page] ??= []).push(entry);
  }
  return next;
}

// The baseline's page entries without those the run exercised and no longer saw.
function prunedPages(pages, { occurred, evaluated }) {
  const next = {};
  for (const [project, byPage] of Object.entries(pages)) {
    for (const [page, entries] of Object.entries(byPage)) {
      const kept = entries.filter(
        (entry) =>
          !evaluated.has(key(project, page, entry.split(":")[0])) ||
          occurred.has(key(project, page, entry))
      );
      ((next[project] ??= {})[page] ??= []).push(...kept);
    }
  }
  return next;
}

// The baseline an update or generate run leaves behind, from the baseline file's content and the
// rows the run recorded. Pure, so that the modes can be tested without a run.
export function nextBaseline(mode, baseline, rows) {
  const { spacing: knownSpacing = {}, ...pages } = baseline;
  const summary = summarise(rows);
  if (mode === "generate") {
    return { pages: generatedPages(summary.occurred), spacing: knownSpacing };
  }
  if (mode !== "update") throw new Error(`unknown UI_BASELINE_MODE ${mode}`);
  const { findings, screens } = summary.spacing;
  return {
    pages: prunedPages(pages, summary),
    spacing: pruneBaseline(knownSpacing, findings, [...screens])
  };
}

async function writeBaseline({ pages, spacing }) {
  const sorted = {};
  for (const project of Object.keys(pages).sort()) {
    sorted[project] = {};
    for (const page of Object.keys(pages[project]).sort()) {
      if (pages[project][page].length)
        sorted[project][page] = pages[project][page].sort();
    }
  }
  for (const screen of Object.keys(spacing).sort()) {
    sorted.spacing ??= {};
    sorted.spacing[screen] = {};
    for (const rule of Object.keys(spacing[screen]).sort())
      sorted.spacing[screen][rule] = spacing[screen][rule];
  }
  // formatted like the rest of the repository, so that format:check passes on the result
  const options = (await prettier.resolveConfig(BASELINE_FILE)) ?? {};
  const text = await prettier.format(JSON.stringify(sorted), {
    ...options,
    parser: "json"
  });
  fs.writeFileSync(BASELINE_FILE, text);
}

// Playwright globalTeardown: applies the update and generate modes once the run ends.
export default async function applyBaselineMode() {
  if (MODE === "check") return;
  const rows = fs.existsSync(SEEN_FILE ?? "")
    ? fs
        .readFileSync(SEEN_FILE, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
  await writeBaseline(nextBaseline(MODE, readBaseline(), rows));
}

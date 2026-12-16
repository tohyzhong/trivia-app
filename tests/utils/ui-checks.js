// What happens with one test's UI log when the test ends: fail on what the baseline does not cover,
// or, in the update and generate modes, record it for the global teardown.
import fs from "node:fs";
import { compareWithBaseline } from "../../scripts/ui-audit.mjs";
import { MODE, SEEN_FILE, readBaseline } from "./ui-baseline";

const describePair = ({ screen, rule, base, head, findings }) =>
  [
    `  spacing ${screen} ${rule}: found ${head}, baseline ${base}`,
    ...findings.map((f) => `    ${f.selector} (${f.detail})`)
  ].join("\n");

// The lines the UI checks report for one test: entries missing from the baseline, new spacing
// findings, a wrong viewport and declared refusals that never happened.
export function uiProblems(log, all, project, viewport) {
  const baseline = all[project] ?? {};
  const fresh = log.seen
    .filter((e) => !(baseline[e.page] ?? []).includes(`${e.kind}:${e.text}`))
    .map((e) => `  ${e.page}  ${e.kind}:${e.text}`);
  const wrongSize = log.viewports.filter(
    (v) => v?.width !== viewport.width || v?.height !== viewport.height
  );
  const grown = compareWithBaseline(log.spacing.findings, all.spacing ?? {});
  const problems = [...new Set(fresh), ...grown.map(describePair)];
  if (wrongSize.length) {
    problems.push(
      `  viewport ${JSON.stringify(wrongSize[0])} is not ${viewport.width}x${viewport.height}`
    );
  }
  for (const r of log.refusals.filter((declared) => declared.hits === 0)) {
    problems.push(
      `  expected refusal never happened: ${r.method} ${r.path} ${r.status}`
    );
  }
  return problems;
}

export function failOnNewEntries(testInfo, log, viewport) {
  const problems = uiProblems(
    log,
    readBaseline(),
    testInfo.project.name,
    viewport
  );
  if (problems.length) {
    throw new Error(
      `UI checks failed on ${testInfo.project.name}; not covered by tests/ui-baseline.json, or declared refusals that did not happen:\n${problems.join("\n")}`
    );
  }
}

export function recordSeen(testInfo, log) {
  if (!SEEN_FILE)
    throw new Error(`UI_BASELINE_MODE=${MODE} needs UI_SEEN_FILE`);
  // a failed or expected-to-fail test saw only part of its screens
  if (testInfo.status !== "passed" || testInfo.expectedStatus !== "passed") {
    return;
  }
  const row = {
    project: testInfo.project.name,
    visited: [...log.visited],
    axe: [...log.axePages],
    seen: log.seen,
    spacing: {
      screens: [...log.spacing.screens],
      findings: log.spacing.findings
    }
  };
  fs.appendFileSync(SEEN_FILE, `${JSON.stringify(row)}\n`);
}

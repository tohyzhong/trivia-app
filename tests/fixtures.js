// Shared Playwright fixture: every test records console errors, uncaught page errors, failed
// requests, HTTP statuses of 400 and above and (through checkA11y) serious or critical axe
// violations, and fails on any entry not listed in tests/ui-baseline.json for its project and page.
// It also applies the project's viewport and touch options to contexts the specs create with
// browser.newContext, and expects tests listed in tests/phone-known.json to fail.
// A test that provokes a refusal on purpose declares it with expectRefusal(page, { method, path,
// status }, action): the fixture waits for that response, asserts its status, and the checks then
// ignore exactly that request and its console line in that test only. A declared refusal that
// never happens fails the test, and so does any refusal nobody declared.
//
// auditScreen(page, name) runs checkA11y and the spacing audit of scripts/ui-audit.mjs on one
// screen; the number of findings of each rule is compared with the baseline's count. The spacing
// baseline was measured with Windows fonts, so another platform measures other text boxes:
// UI_AUDIT_SPACING=off skips the spacing audit there (for example on a Linux CI runner); axe,
// console and request checks still run. Spacing is checked on a local run, where it is unset.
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
import { test as base, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import * as prettier from "prettier";
import {
  auditPage,
  compareWithBaseline,
  pruneBaseline
} from "../scripts/ui-audit.mjs";

const BASELINE_FILE = path.join(__dirname, "ui-baseline.json");
const PHONE_KNOWN_FILE = path.join(__dirname, "phone-known.json");
const MODE = process.env.UI_BASELINE_MODE ?? "check";
const SEEN_FILE = process.env.UI_SEEN_FILE;
const SPACING_OFF = process.env.UI_AUDIT_SPACING === "off";
const PAGE_KINDS = ["console", "pageerror", "request", "http"];
const BLOCKING_IMPACTS = ["serious", "critical"];
const KNOWN_FAILURE_ACTION_TIMEOUT = 30_000;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

const readJson = (file) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
// stack frames carry bundle hashes and positions that change on every build
const STACK_FRAME = /\s+at\s+(\S+\s+\()?https?:[\s\S]*$/;
const clean = (text) =>
  text
    .replace(STACK_FRAME, "")
    .replace(UUID, ":id")
    .replace(/\s+/g, " ")
    .slice(0, 300);

// Only the app's own origin is watched; third-party content (images) is outside its control.
const isLocal = (url) => {
  try {
    return new URL(url).hostname === "localhost";
  } catch {
    return false;
  }
};

function pathOf(url) {
  try {
    const u = new URL(url);
    return u.protocol.startsWith("http") ? clean(u.pathname) : url;
  } catch {
    return clean(url);
  }
}

const pageKey = (page) => (page ? pathOf(page.url()) : "unknown");

function pageOf(request) {
  try {
    return request.frame().page();
  } catch {
    return null; // service worker requests have no frame
  }
}

// A 1x1 transparent PNG.
const PLACEHOLDER_IMAGE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64"
);

// The run stays on this machine: a request to any other host (question images on public sites)
// gets a placeholder image or is refused, so no outside host is contacted and none can fail a test.
const keepLocal = (context) =>
  context.route(
    (url) => !isLocal(url.href),
    (route) =>
      route.request().resourceType() === "image"
        ? route.fulfill({ contentType: "image/png", body: PLACEHOLDER_IMAGE })
        : route.abort("blockedbyclient")
  );

// A refusal a test provokes on purpose: the test declares it (see expectRefusal) and the checks
// then ignore exactly that request and its console line in that test, and fail if it never happens.
const sameRequest = (refusal, method, url) =>
  refusal.method === method && refusal.path.test(new URL(url).pathname);

export const declareRefusal = (log, { method, path, status }) => {
  const refusal = { method: method.toUpperCase(), path, status, hits: 0 };
  log.refusals.push(refusal);
  return refusal;
};

const declaredRefusal = (log, method, url, status) =>
  log.refusals.find((r) => sameRequest(r, method, url) && r.status === status);

// The browser's own console line for a refused request names the status, not the method.
const isDeclaredConsoleLine = (log, text, url) => {
  const status = Number(/status of (\d{3})/.exec(text)?.[1]);
  return (
    Boolean(url) &&
    log.refusals.some(
      (r) => r.status === status && r.path.test(new URL(url).pathname)
    )
  );
};

export const newUiLog = () => ({
  seen: [],
  visited: new Set(),
  axePages: new Set(),
  spacing: { screens: new Set(), findings: [] },
  viewports: [],
  refusals: []
});

export function watch(context, log) {
  const note = (kind, page, text) =>
    log.seen.push({ page: pageKey(page), kind, text: clean(text) });

  context.on("page", (page) => {
    log.viewports.push(page.viewportSize());
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) log.visited.add(pageKey(page));
    });
  });
  context.on("console", (msg) => {
    const { url } = msg.location();
    if (msg.type() === "error" && (!url || isLocal(url))) {
      if (isDeclaredConsoleLine(log, msg.text(), url)) return;
      note("console", msg.page(), msg.text());
    }
  });
  context.on("weberror", (err) =>
    note("pageerror", err.page(), err.error().message)
  );
  context.on("requestfailed", (req) => {
    const reason = req.failure()?.errorText ?? "failed";
    // a request cancelled by navigation or by the app is not a failure
    if (reason !== "net::ERR_ABORTED" && isLocal(req.url())) {
      note(
        "request",
        pageOf(req),
        `${req.method()} ${pathOf(req.url())} ${reason}`
      );
    }
  });
  context.on("response", (res) => {
    if (res.status() >= 400 && isLocal(res.url())) {
      const req = res.request();
      const declared = declaredRefusal(
        log,
        req.method(),
        res.url(),
        res.status()
      );
      if (declared) {
        declared.hits++;
        return;
      }
      note(
        "http",
        pageOf(req),
        `${res.status()} ${req.method()} ${pathOf(res.url())}`
      );
    }
  });
}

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

function failOnNewEntries(testInfo, log, viewport) {
  const problems = uiProblems(
    log,
    readJson(BASELINE_FILE),
    testInfo.project.name,
    viewport
  );
  if (problems.length) {
    throw new Error(
      `UI checks failed on ${testInfo.project.name}; not covered by tests/ui-baseline.json, or declared refusals that did not happen:\n${problems.join("\n")}`
    );
  }
}

function recordSeen(testInfo, log) {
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

// The phone-known.json entry of this test, if it is a known phone failure.
const knownFailure = (testInfo) =>
  testInfo.project.name === "phone-390" &&
  readJson(PHONE_KNOWN_FILE)[
    // the file title uses the platform's separator; the list uses "/"
    testInfo.titlePath.join(" > ").replace(/\\/g, "/").replace(/\s+/g, " ")
  ];

export const test = base.extend({
  // Playwright resets the action timeout of the test's own context from the config after
  // creating it, so a known failure's shorter timeout is set again here (see uiLog).
  context: async ({ context }, use, testInfo) => {
    if (knownFailure(testInfo)) {
      context.setDefaultTimeout(KNOWN_FAILURE_ACTION_TIMEOUT);
    }
    await use(context);
  },
  uiLog: [
    async (
      { browser, viewport, isMobile, hasTouch, deviceScaleFactor },
      use,
      testInfo
    ) => {
      const log = newUiLog();
      const known = knownFailure(testInfo);
      // A known failure that only fails some of the time is skipped: an expected failure that
      // happens to pass would fail the run.
      if (known?.skip) testInfo.skip(true, `${known.finding}: ${known.reason}`);
      else if (known) testInfo.fail(true, `${known.finding}: ${known.reason}`);
      // Contexts made with browser.newContext take only what the spec passes, so the project's
      // viewport and touch options are applied here.
      const newContext = browser.newContext;
      browser.newContext = async (options = {}) => {
        const context = await newContext.call(browser, {
          ...options,
          viewport,
          screen: viewport,
          isMobile,
          hasTouch,
          deviceScaleFactor
        });
        // a test that hits its timeout counts as an unexpected failure, so an expected failure
        // must end by a failed action first
        if (known) context.setDefaultTimeout(KNOWN_FAILURE_ACTION_TIMEOUT);
        watch(context, log);
        await keepLocal(context);
        return context;
      };
      try {
        await use(log);
      } finally {
        browser.newContext = newContext;
      }
      const size = `${viewport.width}x${viewport.height}`;
      testInfo.annotations.push({ type: "viewport", description: size });
      console.log(`[viewport] ${testInfo.project.name} ${size}`);
      if (MODE === "check") failOnNewEntries(testInfo, log, viewport);
      else recordSeen(testInfo, log);
    },
    { auto: true }
  ],

  // Runs `action` (which provokes the refusal), waits for the declared request's response, asserts
  // its status and declares it to the UI checks (see declareRefusal). The test then asserts the
  // message the player sees.
  expectRefusal: async ({ uiLog }, use) => {
    await use(async (page, { method, path, status }, action) => {
      const refusal = declareRefusal(uiLog, { method, path, status });
      const [response] = await Promise.all([
        page.waitForResponse((res) =>
          sameRequest(refusal, res.request().method(), res.url())
        ),
        action()
      ]);
      expect(response.status(), `${method} ${path} status`).toBe(status);
    });
  },

  checkA11y: async ({ uiLog }, use) => {
    await use(async (page) => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      const key = pageKey(page);
      uiLog.axePages.add(key);
      for (const v of violations) {
        if (BLOCKING_IMPACTS.includes(v.impact)) {
          uiLog.seen.push({ page: key, kind: "axe", text: v.id });
        }
      }
    });
  },

  auditScreen: async ({ uiLog, checkA11y }, use, testInfo) => {
    await use(async (page, name) => {
      const screen = `${testInfo.project.name}:${name}`;
      await checkA11y(page);
      if (SPACING_OFF) return;
      uiLog.spacing.screens.add(screen);
      uiLog.spacing.findings.push(...(await auditPage(page, screen)));
    });
  }
});

export { expect };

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

// The baseline an update or generate run leaves behind, from the baseline file's content and the
// rows the run recorded. Pure, so that the modes can be tested without a run.
export function nextBaseline(mode, baseline, rows) {
  const { spacing: knownSpacing = {}, ...pages } = baseline;
  const { occurred, evaluated, spacing } = summarise(rows);
  const next = {};
  if (mode === "generate") {
    for (const id of occurred) {
      const [project, page, entry] = JSON.parse(id);
      ((next[project] ??= {})[page] ??= []).push(entry);
    }
    return { pages: next, spacing: knownSpacing };
  }
  if (mode !== "update") throw new Error(`unknown UI_BASELINE_MODE ${mode}`);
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
  return {
    pages: next,
    spacing: pruneBaseline(knownSpacing, spacing.findings, [...spacing.screens])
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
  await writeBaseline(nextBaseline(MODE, readJson(BASELINE_FILE), rows));
}

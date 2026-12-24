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
// tests/utils/ui-baseline.js describes the baseline file and its modes.
import { test as base, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { auditPage } from "../scripts/ui-audit.mjs";
import { MODE } from "./utils/ui-baseline";
import { failOnNewEntries, recordSeen } from "./utils/ui-checks";
import {
  declareRefusal,
  keepLocal,
  newUiLog,
  pageKey,
  sameRequest,
  watch
} from "./utils/ui-log";

const PHONE_KNOWN_FILE = path.join(__dirname, "phone-known.json");
const SPACING_OFF = process.env.UI_AUDIT_SPACING === "off";
const BLOCKING_IMPACTS = ["serious", "critical"];
const KNOWN_FAILURE_ACTION_TIMEOUT = 30_000;

// The phone-known.json entry of this test, if it is a known phone failure.
const knownFailure = (testInfo) =>
  testInfo.project.name === "phone-390" &&
  fs.existsSync(PHONE_KNOWN_FILE) &&
  JSON.parse(fs.readFileSync(PHONE_KNOWN_FILE, "utf8"))[
    // the file title uses the platform's separator; the list uses "/"
    testInfo.titlePath.join(" > ").replace(/\\/g, "/").replace(/\s+/g, " ")
  ];

// The first visit's How to play dialog covers the game page, so every context starts as one that
// has closed it. A spec about the dialog sets `test.use({ howToPlaySeen: false })`.
const markHowToPlaySeen = (context) =>
  context.addInitScript(() => {
    // A new page starts on about:blank, which has no storage and throws on access.
    if (["http:", "https:"].includes(location.protocol)) {
      localStorage.setItem("howToPlaySeen", "1");
    }
  });

export const test = base.extend({
  howToPlaySeen: [true, { option: true }],
  // Playwright resets the action timeout of the test's own context from the config after
  // creating it, so a known failure's shorter timeout is set again here (see uiLog).
  context: async ({ context, howToPlaySeen }, use, testInfo) => {
    if (howToPlaySeen) await markHowToPlaySeen(context);
    if (knownFailure(testInfo)) {
      context.setDefaultTimeout(KNOWN_FAILURE_ACTION_TIMEOUT);
    }
    await use(context);
  },
  uiLog: [
    async (
      {
        browser,
        viewport,
        isMobile,
        hasTouch,
        deviceScaleFactor,
        howToPlaySeen
      },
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
        if (howToPlaySeen) await markHowToPlaySeen(context);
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
      // A screen is audited settled: a pop-up message dismisses itself after five seconds, and its
      // own spacing would count against whatever screen it lies over.
      await expect(page.locator(".invalid-token:visible")).toHaveCount(0, {
        timeout: 10_000
      });
      await checkA11y(page);
      if (SPACING_OFF) return;
      uiLog.spacing.screens.add(screen);
      uiLog.spacing.findings.push(...(await auditPage(page, screen)));
    });
  }
});

export { expect, declareRefusal, newUiLog, watch };
export { nextBaseline } from "./utils/ui-baseline";
export { uiProblems } from "./utils/ui-checks";

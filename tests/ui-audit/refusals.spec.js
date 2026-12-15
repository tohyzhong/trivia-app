import { test, expect } from "@playwright/test";

import { declareRefusal, newUiLog, uiProblems, watch } from "../fixtures";

const REFUSAL = { method: "POST", path: /^\/api\/refuse\/\d+$/, status: 409 };

// Watches a fresh page the way the UI checks do, declares `declared` refusals, then makes the page
// POST to /api/refuse/1, which the route answers with `answered`. Returns the problems the UI
// checks would report for that test.
async function problemsAfter(browser, { declared, answered }) {
  const context = await browser.newContext();
  const log = newUiLog();
  watch(context, log);
  const refusals = declared.map((refusal) => declareRefusal(log, refusal));
  const page = await context.newPage();
  await page.route("http://localhost:9/**", (route) =>
    route.fulfill({
      status: answered,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify({ message: "refused" })
    })
  );
  await page.goto("about:blank");
  // the console line of a refused request arrives after its response
  await Promise.all([
    answered >= 400
      ? context.waitForEvent("console", (msg) => msg.type() === "error")
      : undefined,
    page.evaluate(() =>
      fetch("http://localhost:9/api/refuse/1", { method: "POST" })
    )
  ]);
  const problems = uiProblems(log, {}, "desktop", page.viewportSize());
  await context.close();
  return { problems, refusals };
}

test.describe("expected refusals", { tag: "@core" }, () => {
  test("a refusal nobody declared is reported, with its console line", async ({
    browser
  }) => {
    const { problems } = await problemsAfter(browser, {
      declared: [],
      answered: 409
    });

    expect(problems).toEqual([
      "  about:blank  http:409 POST /api/refuse/1",
      expect.stringMatching(/^ {2}about:blank {2}console:.*status of 409/)
    ]);
  });

  test("a declared refusal that happens is not reported", async ({
    browser
  }) => {
    const { problems, refusals } = await problemsAfter(browser, {
      declared: [REFUSAL],
      answered: 409
    });

    expect(problems).toEqual([]);
    expect(refusals[0].hits).toBe(1);
  });

  test("a declared refusal that never happens is reported", async ({
    browser
  }) => {
    const { problems } = await problemsAfter(browser, {
      declared: [REFUSAL],
      answered: 200
    });

    expect(problems).toEqual([
      "  expected refusal never happened: POST /^\\/api\\/refuse\\/\\d+$/ 409"
    ]);
  });

  test("a refusal with another status than the declared one is reported", async ({
    browser
  }) => {
    const { problems } = await problemsAfter(browser, {
      declared: [REFUSAL],
      answered: 403
    });

    expect(problems).toEqual([
      "  about:blank  http:403 POST /api/refuse/1",
      expect.stringMatching(/^ {2}about:blank {2}console:.*status of 403/),
      "  expected refusal never happened: POST /^\\/api\\/refuse\\/\\d+$/ 409"
    ]);
  });
});

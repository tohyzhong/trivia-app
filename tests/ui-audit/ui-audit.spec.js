import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import path from "node:path";

import {
  auditPage,
  compareWithBaseline,
  grownCounts,
  pruneBaseline
} from "../../scripts/ui-audit.mjs";

const fixture = (name) =>
  pathToFileURL(path.join(__dirname, "fixtures", name)).href;

const byRuleThenSelector = (a, b) =>
  a.rule.localeCompare(b.rule) || a.selector.localeCompare(b.selector);

const finding = (screen, rule, selector, detail) => ({
  screen,
  rule,
  selector,
  detail
});

test.describe("auditPage", { tag: "@core" }, () => {
  test("reports exactly the known violations of the violation page", async ({
    page
  }) => {
    await page.goto(fixture("violations.html"));

    const findings = await auditPage(page, "violations");

    expect([...findings].sort(byRuleThenSelector)).toEqual([
      finding("violations", "card-padding", '[data-testid="note"]', 12),
      finding(
        "violations",
        "column-start",
        '[data-testid="scores"] > li.shifted:nth-of-type(3)',
        2
      ),
      finding(
        "violations",
        "near-edge",
        '[data-testid="scores"] > li.shifted:nth-of-type(3)',
        2
      ),
      finding(
        "violations",
        "off-scale",
        '[data-testid="page"] > p.after[margin-top]',
        13
      ),
      finding(
        "violations",
        "text-gap",
        '[data-testid="answer-row"] > span:nth-of-type(2)',
        0
      )
    ]);
  });

  test("reports every offset row except one the page centres", async ({
    page
  }) => {
    await page.goto(fixture("centred-block.html"));

    expect(await auditPage(page, "centred")).toEqual([
      finding("centred", "column-start", '[data-testid="offset"]', 48),
      finding("centred", "column-start", '[data-testid="indented"]', 24),
      finding("centred", "column-start", '[data-testid="inset"]', 2),
      finding("centred", "near-edge", '[data-testid="inset"]', 2),
      finding("centred", "column-start", '[data-testid="gutter"]', 32),
      finding("centred", "column-start", '[data-testid="wrapper-offset"]', 16),
      finding("centred", "column-start", '[data-testid="wrapper-near"]', 2),
      finding("centred", "near-edge", '[data-testid="wrapper-near"]', 2),
      finding("centred", "column-start", '[data-testid="margin-gutter"]', 32),
      finding("centred", "column-start", '[data-testid="wide-gutter"]', 40),
      finding("centred", "column-start", '[data-testid="wrapper-gutter"]', 40),
      finding("centred", "column-start", '[data-testid="wrong-axis"]', 8),
      finding("centred", "column-start", '[data-testid="self-start"]', 12),
      finding("centred", "column-start", '[data-testid="wrapper-mixed"]', 64),
      finding("centred", "column-start", '[data-testid="wrapper-shared"]', 24),
      finding("centred", "column-start", '[data-testid="push-flex"]', 200),
      finding("centred", "column-start", '[data-testid="push-grid"]', 220),
      ...["wide-gutter", "wrapped-gutter"].flatMap((row) =>
        ["padding-right", "padding-left"].map((side) =>
          finding("centred", "off-scale", `[data-testid="${row}"][${side}]`, 40)
        )
      )
    ]);
  });

  test("reports nothing for a page that follows the scale", async ({
    page
  }) => {
    await page.goto(fixture("clean.html"));

    expect(await auditPage(page, "clean")).toEqual([]);
  });

  test("starts a row at its picture, unless the picture cannot be seen", async ({
    page
  }) => {
    await page.goto(fixture("pictures.html"));

    expect(await auditPage(page, "pictures")).toEqual(
      ["indented", "unseen", "empty"].map((row) =>
        finding("pictures", "column-start", `[data-testid="${row}"]`, 24)
      )
    );
  });

  test("does not measure elements nobody can see", async ({ page }) => {
    await page.goto(fixture("unseen.html"));

    // the visible off-scale paragraph is the control: the page is not clean, only its unseen parts are skipped
    expect(await auditPage(page, "unseen")).toEqual([
      finding(
        "unseen",
        "off-scale",
        '[data-testid="page"] > p.seen:nth-of-type(1)[margin-top]',
        13
      )
    ]);
  });

  test("an icon-led line starts at its icon, like a picture", async ({
    page
  }) => {
    await page.goto(fixture("icons.html"));

    expect(await auditPage(page, "icons")).toEqual([]);
  });
});

const TEXT_GAP = finding("home", "text-gap", "main > span", 8);
const OTHER_GAP = finding("home", "text-gap", "main > em", 4);
const COLUMN = finding("home", "column-start", "main > li", 2);
const PADDING = finding("home", "card-padding", ".card", 12);
const SCALE = finding("home", "off-scale", "main > p[margin-top]", 13);

test.describe("compareWithBaseline", { tag: "@core" }, () => {
  test("a screen and rule above its count reports all of its findings", () => {
    const grown = compareWithBaseline([TEXT_GAP, PADDING, OTHER_GAP], {
      home: { "card-padding": 1, "text-gap": 1 }
    });

    expect(grown).toEqual([
      {
        screen: "home",
        rule: "text-gap",
        base: 1,
        head: 2,
        findings: [TEXT_GAP, OTHER_GAP]
      }
    ]);
  });

  test("an element found twice on a screen counts once and is listed once", () => {
    const twice = [TEXT_GAP, { ...TEXT_GAP }];

    expect(compareWithBaseline(twice, { home: { "text-gap": 1 } })).toEqual([]);
    expect(compareWithBaseline(twice, {})[0].findings).toEqual([TEXT_GAP]);
  });

  test("the same selector counts once for each rule and each screen", () => {
    const sameSelector = [
      finding("home", "column-start", "main > li", 2),
      finding("home", "near-edge", "main > li", 2),
      finding("profile", "near-edge", "main > li", 2)
    ];

    const grown = compareWithBaseline(sameSelector, {});

    expect(grown.map(({ screen, rule, head }) => [screen, rule, head])).toEqual(
      [
        ["home", "column-start", 1],
        ["home", "near-edge", 1],
        ["profile", "near-edge", 1]
      ]
    );
  });

  test("a screen and rule at or under its count reports nothing", () => {
    const counts = { home: { "card-padding": 3, "text-gap": 1 } };

    expect(compareWithBaseline([TEXT_GAP, PADDING], counts)).toEqual([]);
  });

  test("a screen and rule missing from the baseline is new", () => {
    const counts = { profile: { "text-gap": 5 } };

    expect(compareWithBaseline([TEXT_GAP], counts)).toEqual([
      {
        screen: "home",
        rule: "text-gap",
        base: 0,
        head: 1,
        findings: [TEXT_GAP]
      }
    ]);
  });
});

test.describe("grownCounts", { tag: "@core" }, () => {
  test("returns the counts that rose or are new, and no others", () => {
    const base = {
      home: {
        "card-padding": 1,
        "near-edge": 3,
        "off-scale": 5,
        "text-gap": 2
      }
    };
    const head = {
      home: { "near-edge": 1, "off-scale": 5, "text-gap": 3 },
      play: { "column-start": 2 }
    };

    expect(grownCounts(head, base)).toEqual([
      { screen: "home", rule: "text-gap", base: 2, head: 3 },
      { screen: "play", rule: "column-start", base: 0, head: 2 }
    ]);
  });
});

test.describe("pruneBaseline", { tag: "@core" }, () => {
  test("lowers a count to the current one and drops a pair that no longer occurs", () => {
    const counts = { home: { "card-padding": 2, "text-gap": 3 } };

    expect(pruneBaseline(counts, [TEXT_GAP], ["home"])).toEqual({
      home: { "text-gap": 1 }
    });
  });

  test("drops a screen that has no pair left", () => {
    const counts = { home: { "text-gap": 1 } };

    expect(pruneBaseline(counts, [], ["home"])).toEqual({});
  });

  test("never adds a pair and never raises a count", () => {
    const current = [TEXT_GAP, OTHER_GAP, PADDING, COLUMN, SCALE];

    expect(
      pruneBaseline({ home: { "text-gap": 1 } }, current, ["home"])
    ).toEqual({ home: { "text-gap": 1 } });
  });

  test("keeps screens that were not audited", () => {
    const counts = { profile: { "text-gap": 4 } };

    expect(pruneBaseline(counts, [], ["home"])).toEqual(counts);
  });

  test("leaves the counts it was given unchanged", () => {
    const counts = { home: { "card-padding": 2, "text-gap": 3 } };

    pruneBaseline(counts, [TEXT_GAP], ["home"]);

    expect(counts).toEqual({ home: { "card-padding": 2, "text-gap": 3 } });
  });
});

import { test, expect } from "@playwright/test";

import { nextBaseline } from "../fixtures";

const row = (overrides = {}) => ({
  project: "desktop-1080",
  visited: [],
  axe: [],
  seen: [],
  spacing: { screens: [], findings: [] },
  ...overrides
});

const seen = (page, kind, text) => ({ page, kind, text });

test.describe("nextBaseline", { tag: "@core" }, () => {
  test("update drops entries that no longer occur on the pages and kinds the run exercised", () => {
    const baseline = {
      "desktop-1080": {
        "/a": ["console:still", "console:gone", "axe:not-measured"],
        "/b": ["console:other-page"]
      }
    };
    const rows = [
      row({ visited: ["/a"], seen: [seen("/a", "console", "still")] })
    ];

    const { pages } = nextBaseline("update", baseline, rows);

    expect(pages).toEqual({
      "desktop-1080": {
        "/a": ["console:still", "axe:not-measured"],
        "/b": ["console:other-page"]
      }
    });
  });

  test("update never adds an entry that occurred but is not in the baseline", () => {
    const rows = [
      row({
        visited: ["/a"],
        seen: [
          seen("/a", "console", "kept"),
          seen("/a", "http", "500 GET /api/x")
        ]
      })
    ];

    const { pages } = nextBaseline(
      "update",
      { "desktop-1080": { "/a": ["console:kept"] } },
      rows
    );

    expect(pages).toEqual({ "desktop-1080": { "/a": ["console:kept"] } });
  });

  test("update tightens the spacing counts of the audited screens only", () => {
    const finding = {
      screen: "desktop-1080:home",
      rule: "text-gap",
      selector: "main > span",
      detail: 8
    };
    const baseline = {
      spacing: {
        "desktop-1080:home": { "text-gap": 2 },
        "desktop-1080:play": { "text-gap": 2 }
      }
    };
    const rows = [
      row({
        spacing: { screens: ["desktop-1080:home"], findings: [finding] }
      })
    ];

    const { spacing } = nextBaseline("update", baseline, rows);

    expect(spacing).toEqual({
      "desktop-1080:home": { "text-gap": 1 },
      "desktop-1080:play": { "text-gap": 2 }
    });
  });

  test("generate writes every entry that occurred and keeps the spacing counts", () => {
    const counts = { "desktop-1080:home": { "text-gap": 2 } };
    const rows = [
      row({ seen: [seen("/a", "console", "x"), seen("/a", "axe", "y")] }),
      row({ project: "phone-390", seen: [seen("/b", "http", "z")] })
    ];

    const { pages, spacing } = nextBaseline(
      "generate",
      { spacing: counts },
      rows
    );

    expect(pages).toEqual({
      "desktop-1080": { "/a": ["console:x", "axe:y"] },
      "phone-390": { "/b": ["http:z"] }
    });
    expect(spacing).toEqual(counts);
    expect(nextBaseline("generate", {}, rows).spacing).toEqual({});
  });

  test("an unknown mode is refused", () => {
    expect(() => nextBaseline("generate-everything", {}, [])).toThrow(
      /unknown UI_BASELINE_MODE/
    );
  });
});

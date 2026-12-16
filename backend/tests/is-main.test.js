import { existsSync, mkdirSync, symlinkSync, unlinkSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isMain } from "../scripts/isMain.js";

// Paths are relative to the package folder, where the suite runs.
const LINK = "node_modules/.cache/is-main-link";
const seed = pathToFileURL("scripts/seed.js").href;

// `unlinkSync` removes the link itself and never what it points at.
beforeAll(() => {
  mkdirSync("node_modules/.cache", { recursive: true });
  if (existsSync("node_modules/.cache/is-main-link"))
    unlinkSync("node_modules/.cache/is-main-link");
  // A junction on Windows (no special rights needed), a symlink elsewhere; the target is read from
  // the link's folder.
  symlinkSync("../../scripts", "node_modules/.cache/is-main-link", "junction");
});
afterAll(() => unlinkSync("node_modules/.cache/is-main-link"));

describe("a script started by path", () => {
  it("is the main module when the path goes through a link to it", () => {
    expect(isMain(seed, `${LINK}/seed.js`)).toBe(true);
  });

  it("is not the main module when another script was started", () => {
    expect(isMain(seed, "scripts/seed-e2e.js")).toBe(false);
  });
});

// The aura names are tuned to hold 4.5 to 1 on the lobby's panel grey (AuraContrast.test.jsx).
// A name keeps that on every surface no lighter than the grey, which each surface that shows one
// is held to here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { luminance } from "./contrast";
import { rulesOf, stylesheets } from "./stylesheets";

const PANEL = "rgb(68, 68, 68)";

const tokens = readFileSync(
  path.join(__dirname, "../../src/styles/tokens.css"),
  "utf8"
);

/** The background a stylesheet gives exactly this selector, tokens resolved, as [r, g, b, a]. */
const backgroundOf = (file, selector) => {
  const sheet = stylesheets.find(({ name }) => name === file);
  const value = rulesOf(sheet.css)
    .filter((rule) => rule.selector === selector)
    .flatMap(({ body }) => body.split(";"))
    .map((line) => /^\s*background(?:-color)?\s*:\s*(.+?)\s*$/s.exec(line)?.[1])
    .find(Boolean)
    .replace(
      /var\((--[\w-]+)\)/,
      (_, name) => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)[1]
    );
  if (value === "black") return [0, 0, 0, 1];
  if (value.startsWith("rgb")) return value.match(/[\d.]+/g).map(Number);
  const hex = value.length === 4 ? value.replace(/[^#]/g, "$&$&") : value;
  return [...hex.match(/[0-9a-f]{2}/gi).map((pair) => parseInt(pair, 16)), 1];
};

const over = ([r, g, b, a = 1], under) =>
  [r, g, b].map((top, i) => Math.round(a * top + (1 - a) * under[i]));

/** Layers from the bottom up, the first of them opaque. */
const ground = (...layers) =>
  `rgb(${layers.reduce((under, layer) => over(layer, under), [0, 0, 0]).join(", ")})`;

const leaderboardPage = () =>
  backgroundOf("leaderboard.css", ".leaderboard-container-full");

const SURFACES = {
  "a lobby row": () => [backgroundOf("gamelobby.css", ".game-lobby-users")],
  "the strip beside a question": () => [
    backgroundOf(
      "gamelobby.css",
      ".stats-chat-container .player-stats-container"
    )
  ],
  "the results": () => [backgroundOf("gamelobby.css", ".game-lobby-full")],
  "a profile's head": () => [
    backgroundOf("profile-progress.css", ".progress-card")
  ],
  "a collection tile": () => [
    backgroundOf(
      "profile-collection.css",
      ".collection-card .cosmetic-tile-art"
    )
  ],
  "a leaderboard row": () => [
    leaderboardPage(),
    backgroundOf(
      "leaderboard.css",
      ".leaderboard-container .ag-theme-alpine .ag-row"
    ),
    backgroundOf(
      "leaderboard.css",
      ".leaderboard-container .ag-theme-alpine .ag-cell"
    )
  ],
  "the leaderboard podium": () => [leaderboardPage()]
};

describe("an aura name's surfaces", () => {
  it.each(Object.keys(SURFACES))(
    "%s is no lighter than the lobby panel grey",
    (surface) => {
      expect(luminance(ground(...SURFACES[surface]()))).toBeLessThanOrEqual(
        luminance(PANEL)
      );
    }
  );
});

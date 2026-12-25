import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import TitlePlate from "../../src/components/cosmetics/TitlePlate";
import { BOUGHT_AND_LEVEL_TITLES } from "../../src/components/cosmetics/crestLooks";
import { contrast } from "./contrast";
import { declarationsOf } from "./stylesheets";

// The catalogue titles, their names and the emblem each plate carries.
const EXPECTED = {
  npc: ["NPC", "speech-bubble"],
  "lowkey-genius": ["Lowkey Genius", "light-bulb"],
  "main-character": ["Main Character", "star"],
  "final-boss": ["Final Boss", "horns"],
  "level-5": ["Fresh Spawn", "sprout"],
  "level-30": ["Grind Mode", "gear"],
  "title-100": ["Rizz Master 100", "crown"]
};

// The table's titles, and one of the endless run, which come by rule.
const IDS = [...Object.keys(BOUGHT_AND_LEVEL_TITLES), "title-100"];

const draw = (title) => render(<TitlePlate title={title} />).container;

/** The class that gives a title's plate its material. */
const material = (title) =>
  [...draw(title).firstElementChild.classList].find((name) =>
    name.startsWith("cosmetic-plate--")
  );

const HEX = /#[0-9a-f]{6}|#[0-9a-f]{3}\b/gi;

/**
 * What lies right under a plate's text: its fill's colours. A border's gradient is a layer of
 * its own that the text never touches.
 */
const fillOf = (rule) =>
  [rule["background-color"], rule["background-image"], rule.background]
    .filter(Boolean)
    .join(", ")
    .split(/,(?![^(]*\))/)
    .reduce(
      (layers, part) =>
        /gradient\(|^\s*#/.test(part) || !layers.length
          ? [...layers, part]
          : [...layers.slice(0, -1), `${layers.at(-1)},${part}`],
      []
    )
    .filter((layer) => !layer.includes("border-box"))
    .join(" ")
    .match(HEX) ?? [];

describe("TitlePlate", () => {
  it("has an expectation for every title of the table", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...IDS].sort());
  });

  it.each(IDS)("names %s and shows its emblem", (title) => {
    const [name, emblem] = EXPECTED[title];
    const container = draw(title);

    expect(container.textContent).toBe(name);
    const crest = container.querySelector(`[data-crest="${emblem}"]`);
    expect(crest.closest("svg").getAttribute("aria-hidden")).toBe("true");
  });

  it("gives every title a material of its own", () => {
    expect(new Set(IDS.map(material)).size).toBe(IDS.length);
  });

  it.each(IDS)("writes %s at 4.5 to 1 or better on its fill", (title) => {
    const plate = declarationsOf(`.${material(title)}`);
    const ink = plate.color ?? declarationsOf(".cosmetic-plate").color;
    const fill = fillOf(plate);

    expect(fill.length).toBeGreaterThan(0);
    for (const colour of fill)
      expect(contrast(ink, colour)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["constructor", "title-150", "nope", "", undefined])(
    "draws nothing for the title id %j",
    (title) => {
      expect(draw(title).innerHTML).toBe("");
    }
  );
});

import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import CosmeticAvatar from "../../src/components/cosmetics/CosmeticAvatar";
import { BOUGHT_AND_LEVEL_TITLES } from "../../src/components/cosmetics/crestLooks";
import { contrast } from "./contrast";
import { declarationsOf } from "./stylesheets";

// The lobby panel grey.
const PANEL = "#444444";

const againstPanel = (colour) => contrast(colour, PANEL);

/** The colours a paint draws with: itself, or the stops of the gradient it names. */
const coloursOf = (container, paint) => {
  const id = /^url\(#(.+)\)$/.exec(paint)?.[1];
  if (!id) return [paint];
  return [...container.querySelectorAll("[id]")]
    .find((node) => node.id === id)
    .querySelectorAll("stop");
};
const lowest = (container, paint) =>
  Math.min(
    ...[...coloursOf(container, paint)].map((colour) =>
      againstPanel(
        typeof colour === "string" ? colour : colour.getAttribute("stop-color")
      )
    )
  );

const draw = (props) =>
  render(<CosmeticAvatar size={96} {...props} />).container;

const PRESTIGES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const TITLES = [...Object.keys(BOUGHT_AND_LEVEL_TITLES), "title-100"];

describe("3 to 1 against the lobby panel grey", () => {
  it.each(PRESTIGES)("holds for the star of prestige %i", (prestige) => {
    const container = draw({ prestige });
    const fill = container
      .querySelector("[data-star] polygon")
      .getAttribute("fill");
    expect(lowest(container, fill)).toBeGreaterThanOrEqual(3);
  });

  it.each(PRESTIGES)("holds for the pill of prestige %i", (prestige) => {
    const pill = draw({ prestige, size: 32 }).querySelector("[data-star]");
    expect(againstPanel(pill.style.backgroundColor)).toBeGreaterThanOrEqual(3);
  });

  it("holds for the ring, crown and pips after the tenth prestige", () => {
    const container = draw({ prestige: 10, masterLevels: 900 });
    const paints = [
      ["[data-ring]", "stroke"],
      ["[data-crown]", "fill"],
      ["[data-pip]", "fill"]
    ].map(([selector, name]) =>
      container.querySelector(selector).getAttribute(name)
    );
    for (const paint of paints)
      expect(lowest(container, paint)).toBeGreaterThanOrEqual(3);
  });

  // Frames need not reach 3 to 1, but the thinnest ring must not fade into the panel.
  it("keeps the thin Doomscroll Ring visible all the way round", () => {
    const container = draw({ frame: "doomscroll-ring" });
    const paint = container
      .querySelector("[data-motif] circle[stroke]")
      .getAttribute("stroke");
    expect(lowest(container, paint)).toBeGreaterThanOrEqual(2);
  });

  it.each(TITLES)("holds for the rim of the %s crest", (title) => {
    const container = draw({ title });
    const rim = container
      .querySelector("[data-crest] > circle")
      .getAttribute("stroke");
    expect(lowest(container, rim)).toBeGreaterThanOrEqual(3);
  });
});

describe("the small star of an avatar of the lists", () => {
  const shapeOf = (prestige) =>
    draw({ prestige, size: 40 }).querySelector("[data-star] polygon");
  const numberColour = declarationsOf(".cosmetic-star").color;

  it.each(PRESTIGES)(
    "carries the number of prestige %i at 4.5 to 1 on its own fill",
    (prestige) => {
      const fill = shapeOf(prestige).getAttribute("fill");
      expect(contrast(numberColour, fill)).toBeGreaterThanOrEqual(4.5);
    }
  );

  it("carries the two-digit tenth at 4.5 to 1 on its gold rim too", () => {
    // By hand: black on #ba880c is about 6.6 to 1.
    const rim = shapeOf(10).getAttribute("stroke");
    expect(contrast(numberColour, rim)).toBeGreaterThanOrEqual(4.5);
  });

  it("shows the tenth white with a gold rim, unlike the gold fourth", () => {
    const tenth = shapeOf(10);
    const rim = tenth.getAttribute("stroke");
    const [red, green, blue] = rim
      .match(/[0-9a-f]{2}/gi)
      .map((pair) => parseInt(pair, 16));

    expect(tenth.getAttribute("fill")).toBe("#ffffff");
    // Gold: red above green, green far above blue.
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue * 3);
    expect(shapeOf(4).getAttribute("fill")).not.toBe("#ffffff");
    // The rim has to stand out from the panel and from the white it surrounds.
    expect(againstPanel(rim)).toBeGreaterThanOrEqual(3);
    expect(contrast(rim, "#ffffff")).toBeGreaterThanOrEqual(3);
  });

  it.each([1, 4, 8, 9])(
    "keeps the black outline on prestige %i, so only the tenth has a rim",
    (prestige) => {
      expect(shapeOf(prestige).getAttribute("stroke")).toBe("#000");
    }
  );
});

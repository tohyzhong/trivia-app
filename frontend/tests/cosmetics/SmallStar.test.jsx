import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import CosmeticAvatar from "../../src/components/cosmetics/CosmeticAvatar";
import { declarationsOf } from "./stylesheets";

const PRESTIGES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
// The sizes of the lists: from the smallest star up to the last size before the crown.
const LIST_SIZES = [40, 48, 63];

const draw = (props) => render(<CosmeticAvatar {...props} />).container;

const starOf = (props) => draw(props).querySelector("[data-star]");

/** The box the stylesheets give the star, in px. */
const boxOf = (node) => {
  const declared = Object.assign(
    {},
    ...[...node.classList].map((name) => declarationsOf(`.${name}`))
  );
  return Object.fromEntries(
    ["bottom", "width", "height"].map((side) => [
      side,
      parseFloat(declared[side])
    ])
  );
};

/** How far the star shape itself spans in its drawing, the outline included. */
const extentOf = (node) => {
  const shape = node.querySelector("polygon");
  const half = Number(shape.getAttribute("stroke-width")) / 2;
  const points = shape
    .getAttribute("points")
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(",").map(Number));
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return {
    left: Math.min(...xs) - half,
    right: Math.max(...xs) + half,
    top: Math.min(...ys) - half,
    bottom: Math.max(...ys) + half
  };
};

/** Today's smaller star of the tenth prestige, the one the lists take over. */
const reference = () => starOf({ prestige: 10, size: 64 });

describe("the star on an avatar of the lists", () => {
  it.each(LIST_SIZES)(
    "has the size and place of the tenth's star at %i px, for every prestige",
    (size) => {
      const model = reference();
      const viewBox = model.querySelector("svg").getAttribute("viewBox");
      const wanted = extentOf(model);
      for (const prestige of PRESTIGES) {
        const node = starOf({ prestige, size });
        expect(boxOf(node)).toEqual(boxOf(model));
        expect(node.querySelector("svg").getAttribute("viewBox")).toBe(viewBox);
        const got = extentOf(node);
        // Never beyond the model, and within half a unit of it.
        for (const side of ["left", "top"]) {
          expect(got[side]).toBeGreaterThanOrEqual(wanted[side] - 0.01);
          expect(got[side]).toBeLessThanOrEqual(wanted[side] + 0.5);
        }
        for (const side of ["right", "bottom"]) {
          expect(got[side]).toBeLessThanOrEqual(wanted[side] + 0.01);
          expect(got[side]).toBeGreaterThanOrEqual(wanted[side] - 0.5);
        }
      }
    }
  );

  it("gives the star at 40 px the written 40 px box, 16 px below the avatar", () => {
    // The report's table: star form at 48 / 40 px, "crowned" art without its crown.
    expect(boxOf(starOf({ prestige: 10, size: 40 }))).toEqual({
      bottom: -16,
      width: 40,
      height: 40
    });
  });

  it("draws the pill at 39 px and the star from 40 px", () => {
    expect(starOf({ prestige: 10, size: 39 }).dataset.star).toBe("pill");
    expect(starOf({ prestige: 10, size: 40 }).dataset.star).toBe("star");
  });

  it.each([
    [40, false],
    [48, false],
    [63, false],
    [64, true],
    [96, true]
  ])("at %i px crowns the tenth: %s", (size, crowned) => {
    const node = starOf({ prestige: 10, masterLevels: 700, size });

    expect(node.querySelector("[data-crown]") !== null).toBe(crowned);
  });

  it.each([64, 96])("keeps the other prestiges' own star at %i px", (size) => {
    const node = starOf({ prestige: 3, size });

    expect(node.querySelector("svg").getAttribute("viewBox")).toBe("0 0 40 40");
  });
});

describe("the number on the small star", () => {
  const numberOf = (props) => starOf(props).querySelector("[data-number]");

  it.each(LIST_SIZES)("sits directly on the star at %i px", (size) => {
    for (const prestige of PRESTIGES)
      expect(numberOf({ prestige, size }).style.backgroundColor).toBe("");
    expect(Object.keys(declarationsOf(".cosmetic-star-number"))).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^background/)])
    );
  });

  it.each([64, 96])("keeps its round patch at %i px", (size) => {
    expect(numberOf({ prestige: 3, size }).style.backgroundColor).not.toBe("");
  });
});

// Every count from none to 1,200 endless levels, a hundred at a time.
const COUNTS = Array.from({ length: 13 }, (_, hundred) => hundred * 100);

/** The lowest point one part of the mark draws, in the units of its drawing. */
const lowestOf = (part) => {
  const number = (name, unset = 0) => Number(part.getAttribute(name) ?? unset);
  const half = number("stroke-width", part.getAttribute("stroke") ? 1 : 0) / 2;
  if (part.tagName === "polygon") return extentOf(part.parentNode).bottom;
  if (part.tagName === "circle") return number("cy") + number("r") + half;
  if (part.matches("[data-crown]"))
    // Straight lines only: every second number is a height.
    return (
      Math.max(
        ...part
          .getAttribute("d")
          .match(/[\d.]+/g)
          .filter((_, at) => at % 2 === 1)
          .map(Number)
      ) + half
    );
  if (part.tagName === "path") {
    // An arc over the top from one low end to the other, its ends cut square.
    const [x1, y1, radius, , , large, sweep, x2, y2] = part
      .getAttribute("d")
      .match(/-?[\d.]+/g)
      .map(Number);
    expect([large, sweep, y1 - y2 < 0.01]).toEqual([1, 1, true]);
    expect(x1).toBeLessThan(x2);
    const centre = y1 - Math.sqrt(radius ** 2 - ((x2 - x1) / 2) ** 2);
    return centre + ((radius + half) * (y1 - centre)) / radius;
  }
  throw new Error(`Cannot read <${part.tagName}>`);
};

/** How far below the avatar's box the mark reaches, in px. */
const reachOf = (node) => {
  const svg = node.querySelector("svg");
  const units = Number(svg.getAttribute("viewBox").split(" ")[3]);
  const { bottom, height } = boxOf(node);
  const parts = [...svg.querySelectorAll("*:not(defs, defs *)")];
  const lowest = Math.max(...parts.map(lowestOf));
  return (lowest * height) / units - height - bottom;
};

/** Each pip's middle and radius in px, from the avatar's top left corner. */
const dotsOf = (node, size) => {
  const { bottom, width, height } = boxOf(node);
  const scale = width / 64;
  return [...node.querySelectorAll("[data-pip]")].map((pip) => ({
    x: (size - width) / 2 + Number(pip.getAttribute("cx")) * scale,
    y: size - bottom - height + Number(pip.getAttribute("cy")) * scale,
    radius: (Number(pip.getAttribute("r")) + 0.5) * scale
  }));
};

describe("the endless run on an avatar of the lists", () => {
  // By hand: the star's lowest point is 34 + 19 cos 36 + 0.8 = 50.17 of 64 units in a 40 px
  // box that hangs 16 px below the avatar.
  const BARE_REACH = 7.36;

  it.each(LIST_SIZES)(
    "reaches no lower than the bare star at %i px, whatever the count",
    (size) => {
      const bare = reachOf(reference());
      expect(bare).toBeCloseTo(BARE_REACH, 1);
      for (const masterLevels of COUNTS) {
        const node = starOf({ prestige: 10, masterLevels, size });
        expect(reachOf(node)).toBeLessThanOrEqual(bare + 1e-9);
      }
    }
  );

  it.each(LIST_SIZES)("keeps every dot off the picture at %i px", (size) => {
    // The larger picture of a player without a frame.
    const picture =
      (parseFloat(declarationsOf(".cosmetic-picture--plain").width) / 200) *
      size;
    for (const masterLevels of COUNTS) {
      const node = starOf({ prestige: 10, masterLevels, size });
      const dots = dotsOf(node, size);
      expect(dots).toHaveLength((masterLevels / 100) % 5);
      for (const { x, y, radius } of dots)
        expect(Math.hypot(x - size / 2, y - size / 2) - radius).toBeGreaterThan(
          picture
        );
    }
  });

  it.each(LIST_SIZES)(
    "opens the gilded ring at the bottom at %i px",
    (size) => {
      const node = starOf({ prestige: 10, masterLevels: 500, size });

      expect(node.querySelector("[data-ring]").tagName).toBe("path");
    }
  );

  it.each([64, 96])("keeps the ring whole at %i px", (size) => {
    const node = starOf({ prestige: 10, masterLevels: 500, size });

    expect(node.querySelector("[data-ring]").tagName).toBe("circle");
  });
});

describe("the text alternative of an avatar of the lists", () => {
  it.each(LIST_SIZES)("still says the prestige and levels at %i px", (size) => {
    const container = draw({
      frame: "rizz-glow",
      title: "npc",
      prestige: 10,
      masterLevels: 730,
      size
    });

    expect(
      container.querySelector('[role="img"]').getAttribute("aria-label")
    ).toBe(
      "Rizz Glow frame, NPC title, prestige 10 with 700 Rizz Master levels"
    );
  });
});

describe("endless levels before the tenth prestige", () => {
  it.each([...LIST_SIZES, 64, 96])(
    "add nothing to the star at %i px",
    (size) => {
      const node = starOf({ prestige: 3, masterLevels: 700, size });

      expect(
        node.querySelector("[data-ring], [data-pip], [data-count]")
      ).toBeNull();
    }
  );
});

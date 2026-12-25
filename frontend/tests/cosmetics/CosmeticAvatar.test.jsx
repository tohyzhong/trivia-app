import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import CosmeticAvatar from "../../src/components/cosmetics/CosmeticAvatar";

// The catalogue frames and the motif each one is drawn with.
const FRAMES = [
  ["doomscroll-ring", "scroll-track"],
  ["rizz-glow", "neon-sparkles"],
  ["gigachad-gold", "laurel"],
  ["brainrot-flame", "flames"],
  ["level-20", "streak-segments"],
  ["level-50", "floating-halo"],
  ["prestige-1", "bevel-circle"],
  ["prestige-2", "double-circle"],
  ["prestige-3", "dashed-plates"],
  ["prestige-4", "boxed-studs"],
  ["prestige-5", "hex-gems"],
  ["prestige-6", "heat-octagon"],
  ["prestige-7", "diamond-shards"],
  ["prestige-8", "shield-wings"],
  ["prestige-9", "petal-bloom"],
  ["prestige-10", "crown-burst"]
];

const draw = (props) =>
  render(<CosmeticAvatar size={96} {...props} />).container;

// Shapes and positions only, so that two frames that differ in colour alone count as the same.
const GEOMETRY = [
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "width",
  "height",
  "d",
  "points",
  "transform",
  "stroke-width",
  "stroke-dasharray"
];
const outline = (container) =>
  [...container.querySelectorAll("svg *:not(defs, defs *, g)")]
    .map(
      (shape) =>
        `${shape.tagName} ${GEOMETRY.map((name) => shape.getAttribute(name)).join()}`
    )
    .join("\n");

const count = (container, selector) =>
  container.querySelectorAll(selector).length;

describe("CosmeticAvatar frames", () => {
  it.each(FRAMES)("draws %s with its %s motif", (frame, motif) => {
    const container = draw({ frame });
    const motifs = container.querySelectorAll("[data-motif]");
    expect([...motifs].map((node) => node.dataset.motif)).toEqual([motif]);
  });

  it("gives all 16 frames an outline of their own", () => {
    const outlines = FRAMES.map(([frame]) => outline(draw({ frame })));
    expect(new Set([...outlines, outline(draw({}))]).size).toBe(17);
  });

  it.each([
    ["level-20", "path", 5, "segments"],
    ["prestige-2", "circle[stroke]", 2, "rings"],
    ["prestige-3", "rect", 16, "plates"],
    ["prestige-9", "path", 12, "petals"]
  ])("draws %s with %s: %i %s", (frame, shape, number) => {
    expect(count(draw({ frame }), `[data-motif] ${shape}`)).toBe(number);
  });

  it.each(["no-such-frame", "constructor", "", undefined])(
    "draws the plain avatar for the frame id %j",
    (frame) => {
      const container = draw({ frame });
      expect(count(container, "[data-motif]")).toBe(0);
      expect(count(container, "svg circle")).toBe(1);
      expect(count(container, "img")).toBe(1);
    }
  );

  it("draws the player's own picture, and the default one without it", () => {
    const own = draw({ picture: "/api/pictures/abc", frame: "rizz-glow" });
    expect(own.querySelector("img").getAttribute("src")).toBe(
      "http://api.test/api/pictures/abc"
    );
    expect(draw({}).querySelector("img").getAttribute("src")).toContain(
      "default-avatar"
    );
  });

  it.each(FRAMES)("paints %s only with gradients it defines", (frame) => {
    const container = draw({
      frame,
      title: "final-boss",
      prestige: 10,
      masterLevels: 700
    });
    const used = [...container.querySelectorAll("[fill], [stroke]")]
      .flatMap((node) => [
        node.getAttribute("fill"),
        node.getAttribute("stroke")
      ])
      .map((paint) => /^url\(#(.+)\)$/.exec(paint ?? "")?.[1])
      .filter(Boolean);
    const defined = [...container.querySelectorAll("[id]")].map(
      (node) => node.id
    );
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((id) => !defined.includes(id))).toEqual([]);
  });

  it("keeps gradient ids apart when a list shows the same avatar twice", () => {
    const worn = {
      size: 96,
      frame: "brainrot-flame",
      title: "final-boss",
      prestige: 10,
      masterLevels: 700
    };
    const { container } = render(
      <>
        <CosmeticAvatar {...worn} />
        <CosmeticAvatar {...worn} />
      </>
    );
    const ids = [...container.querySelectorAll("[id]")].map((node) => node.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// The catalogue titles and the emblem of each.
const TITLES = [
  ["npc", "speech-bubble"],
  ["lowkey-genius", "light-bulb"],
  ["main-character", "star"],
  ["final-boss", "horns"],
  ["level-5", "sprout"],
  ["level-30", "gear"],
  ["title-100", "crown"]
];

const crestOf = (props) => draw(props).querySelector("[data-crest]");

/** Where the middle of the 24 by 24 emblem lands on the 100 by 100 avatar. */
const crestCentre = (props) => {
  const [x, y, scale] = crestOf(props)
    .getAttribute("transform")
    .match(/-?[\d.]+/g)
    .map(Number);
  return [Math.round(x + 12 * scale), Math.round(y + 12 * scale)];
};

describe("CosmeticAvatar title crest", () => {
  it.each(TITLES)("crowns the frame for %s with its %s", (title, emblem) => {
    expect(crestOf({ title, frame: "prestige-1" }).dataset.crest).toBe(emblem);
    expect(crestOf({ title }).dataset.crest).toBe(emblem);
  });

  it.each(["no-such-title", "title-150", "title-0", "constructor"])(
    "draws no crest for the title id %j",
    (title) => {
      expect(crestOf({ title })).toBeNull();
    }
  );

  it.each([
    ["level-50", [80, 20]],
    ["gigachad-gold", [80, 20]],
    ["brainrot-flame", [80, 20]],
    ["prestige-10", [80, 20]],
    ["prestige-9", [50, 10]],
    ["rizz-glow", [50, 10]]
  ])("sets the crest clear of the ornament of %s", (frame, centre) => {
    expect(crestCentre({ frame, title: "npc" })).toEqual(centre);
  });
});

describe("CosmeticAvatar sizes", () => {
  it.each([
    [128, 26],
    [96, 26],
    [95, 30],
    [48, 30]
  ])("draws the crest at %i px %i units wide", (size, width) => {
    const [, , scale] = crestOf({ title: "npc", size })
      .getAttribute("transform")
      .match(/-?[\d.]+/g)
      .map(Number);
    expect(scale * 24).toBeCloseTo(width);
  });

  const dressed = { frame: "gigachad-gold", title: "npc" };

  it("shows the crest and the fine motifs from 48 px", () => {
    const container = draw({ ...dressed, size: 48 });
    expect(count(container, "[data-crest]")).toBe(1);
    expect(count(container, "ellipse")).toBe(12);
  });

  it("hides both at 40 px and keeps the outline", () => {
    const container = draw({ ...dressed, size: 40 });
    expect(count(container, "[data-crest]")).toBe(0);
    expect(count(container, "ellipse")).toBe(0);
    expect(count(container, "[data-motif] circle[stroke]")).toBe(2);
  });

  it("keeps one sparkle of the neon tube at 40 px", () => {
    const sparkles = (size) =>
      count(draw({ frame: "rizz-glow", size }), 'path[fill="#fff"]');
    expect([sparkles(40), sparkles(48)]).toEqual([1, 3]);
  });
});

describe("CosmeticAvatar text alternative", () => {
  it.each([
    [
      { frame: "rizz-glow", title: "npc", prestige: 3 },
      "Rizz Glow frame, NPC title, prestige 3"
    ],
    [{ frame: "level-20" }, "Streak Ring frame"],
    [{ title: "title-300" }, "no frame, Rizz Master 300 title"],
    [{ prestige: 2 }, "no frame, prestige 2"]
  ])("reads %j as one picture: %s", (props, name) => {
    const container = draw(props);
    const images = container.querySelectorAll('[role="img"]');
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("aria-label")).toBe(name);
  });

  it.each([
    {},
    { frame: "no-such-frame", title: "no-such-title" },
    { prestige: 0 },
    { prestige: 11 }
  ])("gives the plain avatar %j no description of its own", (props) => {
    const container = draw(props);
    expect(container.querySelector('[role="img"], [aria-label]')).toBeNull();
    expect(container.querySelector("img").getAttribute("alt")).toBe("");
  });

  it("hides every layer, the crest and the star from the reader", () => {
    const container = draw({
      frame: "prestige-10",
      title: "final-boss",
      prestige: 10,
      masterLevels: 700
    });
    const layers = container.querySelectorAll("svg, [data-crest], [data-star]");
    expect(container.querySelector("[data-crest]")).not.toBeNull();
    expect(container.querySelector("[data-star]")).not.toBeNull();
    for (const layer of layers)
      expect(layer.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelector("img").getAttribute("alt")).toBe("");
  });
});

describe("CosmeticAvatar without a usable size", () => {
  it.each([0, -40, Number.NaN, Number.POSITIVE_INFINITY, undefined])(
    "draws nothing at size %j",
    (size) => {
      const container = draw({
        size,
        frame: "gigachad-gold",
        title: "npc",
        prestige: 3
      });
      expect(container.innerHTML).toBe("");
    }
  );
});

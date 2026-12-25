// The ten prestige frames: each its own shape, in the badge colour of its prestige.
import { createElement as el, Fragment, type ReactNode } from "react";
import type { FrameLook } from "./cosmeticLooks";
import { PRESTIGE_COLOURS } from "./prestige";
import {
  DARK,
  disc,
  each,
  glow,
  GOLD,
  metalDefs,
  moving,
  placed,
  point,
  polygonPoints,
  prismDefs,
  range,
  ring,
  spark,
  starPoints,
  stud,
  type Paint
} from "./shapes";

const polygon = (
  points: string,
  width: number,
  stroke: string,
  opacity?: number
) =>
  el("polygon", {
    points,
    fill: "none",
    stroke,
    strokeWidth: width,
    strokeLinejoin: "round",
    opacity
  });

const shape = (points: string) => el("polygon", { points, fill: DARK });

const SHIELD =
  "M17 10H83Q88 10 88 15V52Q88 78 50 94Q12 78 12 52V15Q12 10 17 10Z";

const dash = (index: number, paint: Paint) => {
  const [x, y] = point(50, 50, 37, -90 + index * 22.5);
  return placed(
    x,
    y,
    index * 22.5,
    el("rect", {
      x: -3.4,
      y: -3,
      width: 6.8,
      height: 6,
      rx: 1.4,
      fill: paint("metal"),
      stroke: DARK,
      strokeWidth: 0.6
    })
  );
};

const facet = (index: number) => {
  const corner = (radius: number, step: number) =>
    point(50, 50, radius, step * 60).join(",");
  return el("polygon", {
    points: [
      corner(34.5, index),
      corner(34.5, index + 1),
      corner(46, index + 1),
      corner(46, index)
    ].join(" "),
    fill: index % 2 ? "rgba(0,0,0,.18)" : "rgba(255,255,255,.3)",
    stroke: DARK,
    strokeWidth: 0.6
  });
};

const shard = (angle: number, index: number): ReactNode => {
  const [x, y] = point(50, 50, 33, angle);
  const [tipX, tipY] = point(50, 50, 45, angle);
  const ice = el("polygon", {
    points: "-3.2,0 0,-10 3.2,0",
    fill: "#e0faff",
    stroke: "#38bdf8",
    strokeWidth: 0.6
  });
  return el(
    Fragment,
    null,
    placed(x, y, angle + 90, ice),
    index < 3 ? moving("twinkle", spark(tipX, tipY, 4.4), index) : null
  );
};

const feather = (side: number, index: number, paint: Paint) =>
  el("ellipse", {
    transform: `translate(${50 + side * (44 - index * 1.5)} ${22 + index * 9}) rotate(${side * (-28 + index * 20)})`,
    rx: 9,
    ry: 3.1,
    fill: paint("metal"),
    stroke: DARK,
    strokeWidth: 0.6
  });

const petal = (index: number, paint: Paint) => {
  const long = index % 2 === 0;
  const reach = long ? 48 : 42;
  return placed(
    50,
    50,
    index * 30,
    el("path", {
      d: `M0 -26Q-8 ${8 - reach} 0 ${-reach}Q8 ${8 - reach} 0 -26Z`,
      fill: long ? paint("metal") : "#b45309",
      stroke: DARK,
      strokeWidth: 0.6
    })
  );
};

const bloomSpark = (petalIndex: number, index: number) => {
  const [x, y] = point(50, 50, 45, -90 + petalIndex * 30);
  return moving("twinkle", spark(x, y, 4.4), index);
};

const crownRay = (index: number) =>
  placed(
    50,
    50,
    index * 36,
    el("path", {
      d: "M-1.8 -34L0 -49L1.8 -34Z",
      fill: "#fff",
      opacity: 0.5
    })
  );

const gem = (paint: Paint) => {
  const [x, y] = point(50, 50, 42, -150);
  const stone = el("polygon", {
    points: `${x},${y - 4} ${x + 3.4},${y} ${x},${y + 4} ${x - 3.4},${y}`,
    fill: paint("prism"),
    stroke: DARK,
    strokeWidth: 0.6
  });
  return moving("glow", stone);
};

const prestige = (
  level: number,
  look: Omit<FrameLook, "metal">
): FrameLook => ({ metal: PRESTIGE_COLOURS[level - 1], ...look });

export const PRESTIGE_FRAME_LOOKS: Record<string, FrameLook> = {
  "prestige-1": prestige(1, {
    name: "Ring of Rizz",
    motif: "bevel-circle",
    base: disc(37),
    ring: (paint) => ring(37, 7, paint("metal")),
    front: () =>
      el(
        Fragment,
        null,
        ring(33.2, 0.8, DARK, 0.6),
        ring(40.6, 0.7, "#fff", 0.7)
      )
  }),
  "prestige-2": prestige(2, {
    name: "Double Rizz",
    motif: "double-circle",
    base: disc(34),
    ring: (paint) =>
      el(
        Fragment,
        null,
        ring(40, 3.2, paint("metal")),
        ring(34, 3.2, paint("metal"))
      ),
    fine: (paint) => each([10, 90], (x) => stud(x, 50, 4, paint))
  }),
  "prestige-3": prestige(3, {
    name: "Dashed Dreams",
    motif: "dashed-plates",
    base: disc(34),
    ring: (paint) => each(range(16), (i) => dash(i, paint))
  }),
  "prestige-4": prestige(4, {
    name: "Boxed Aura",
    motif: "boxed-studs",
    shine: true,
    base: el("rect", {
      x: 8,
      y: 8,
      width: 84,
      height: 84,
      rx: 20,
      fill: DARK
    }),
    ring: (paint) =>
      el("rect", {
        x: 9,
        y: 9,
        width: 82,
        height: 82,
        rx: 20,
        fill: "none",
        stroke: paint("metal"),
        strokeWidth: 6
      }),
    fine: (paint) =>
      each(
        [
          [14.9, 14.9],
          [85.1, 14.9],
          [14.9, 85.1],
          [85.1, 85.1]
        ],
        ([x, y]) => stud(x, y, 4.4, paint)
      )
  }),
  "prestige-5": prestige(5, {
    name: "Hex Appeal",
    motif: "hex-gems",
    shine: true,
    base: shape(polygonPoints(6, 41, 0)),
    ring: (paint) => polygon(polygonPoints(6, 41, 0), 10, paint("metal")),
    fine: () => each(range(6), facet)
  }),
  "prestige-6": prestige(6, {
    name: "Octo-Rizz",
    motif: "heat-octagon",
    shine: true,
    halo: ["#ff5722", "#ff5722"],
    back: (paint) => glow(paint),
    base: shape(polygonPoints(8, 42, 22.5)),
    ring: (paint) => polygon(polygonPoints(8, 42, 22.5), 6, paint("metal")),
    front: () => polygon(polygonPoints(8, 36, 22.5), 0.8, DARK, 0.7)
  }),
  "prestige-7": prestige(7, {
    name: "Diamond Hands",
    motif: "diamond-shards",
    base: shape(polygonPoints(4, 47)),
    ring: (paint) => polygon(polygonPoints(4, 47), 6, paint("metal")),
    fine: () => each([45, 135, 225, 315], shard)
  }),
  "prestige-8": prestige(8, {
    name: "Shield of Sigma",
    motif: "shield-wings",
    fineBack: (paint) =>
      each([-1, 1], (side) => each(range(3), (i) => feather(side, i, paint))),
    base: el("path", { d: SHIELD, fill: DARK }),
    ring: (paint) =>
      el("path", {
        d: SHIELD,
        fill: "none",
        stroke: paint("metal"),
        strokeWidth: 6,
        strokeLinejoin: "round"
      })
  }),
  "prestige-9": prestige(9, {
    name: "Aura Bloom",
    motif: "petal-bloom",
    back: (paint) => each(range(12), (i) => petal(i, paint)),
    base: disc(33.5),
    ring: (paint) => ring(33, 3, paint("metal")),
    fine: () => each([2, 6, 10], bloomSpark)
  }),
  "prestige-10": prestige(10, {
    name: "Crown Jewel",
    motif: "crown-burst",
    crest: "upperRight",
    defs: (id) =>
      el(Fragment, null, prismDefs(id("prism")), metalDefs(id("gold"), GOLD)),
    fineBack: () => moving("spin", each(range(10), crownRay)),
    ring: (paint) =>
      el(
        Fragment,
        null,
        el("polygon", {
          points: starPoints(10, 46, 38),
          fill: paint("metal"),
          stroke: DARK,
          strokeWidth: 0.8,
          strokeLinejoin: "round"
        }),
        disc(33)
      ),
    front: (paint) =>
      el("path", {
        d: "M38 12L35 3L43 8L50 0L57 8L65 3L62 12Z",
        fill: paint("gold"),
        stroke: DARK,
        strokeWidth: 0.8,
        strokeLinejoin: "round"
      }),
    fine: gem
  })
};

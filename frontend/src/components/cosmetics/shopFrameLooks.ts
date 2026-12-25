// The frames bought with coins and the two earned by level.
import { createElement as el, Fragment } from "react";
import type { FrameLook } from "./cosmeticLooks";
import {
  arc,
  DARK,
  disc,
  each,
  glow,
  GOLD,
  metalDefs,
  moving,
  placed,
  point,
  range,
  ring,
  spark,
  type Paint
} from "./shapes";

const scrollChevron = (angle: number) => {
  const [x, y] = point(50, 50, 34, angle);
  return el("polyline", {
    transform: `translate(${x} ${y})`,
    points: "-4.5,-2.7 0,2.1 4.5,-2.7",
    fill: "none",
    stroke: "#e5e7eb",
    strokeWidth: 2.2,
    strokeLinecap: "round",
    strokeLinejoin: "round"
  });
};

const scrollTrack = ([from, to]: number[]) =>
  el("path", {
    d: arc(34, from, to),
    fill: "none",
    stroke: DARK,
    strokeWidth: 6,
    strokeDasharray: "1.8 2.2"
  });

const sparkleAt = (clock: number) => {
  const [x, y] = point(50, 50, 45, clock - 90);
  return spark(x, y, 6.5);
};

// Leaf angle and the side of the ring it is on.
const LEAVES = [
  ...[120, 140, 160, 180, 200, 220].map((angle) => [angle, 1]),
  ...[60, 40, 20, 0, -20, -40].map((angle) => [angle, -1])
];

const laurelLeaf = ([angle, side]: number[], paint: Paint) => {
  const [x, y] = point(50, 50, 43.5, angle);
  return el("ellipse", {
    transform: `translate(${x} ${y}) rotate(${angle + side * 20})`,
    rx: 3.1,
    ry: 6.4,
    fill: paint("metal"),
    stroke: DARK,
    strokeWidth: 0.5
  });
};

const tongue = (
  turn: number,
  [height, width]: [number, number],
  fill: string,
  delay: number
) => {
  const flame = el("path", {
    d: `M${-width} 0Q${-width - 0.5} ${-height * 0.5} -1 ${-height}Q.5 ${-height * 0.55} 2 ${-height * 0.7}Q${width + 1} ${-height * 0.4} ${width} 0Z`,
    fill
  });
  return el(
    "g",
    { transform: `translate(50 50) rotate(${turn}) translate(0 -33)` },
    moving("flick", flame, delay)
  );
};

const BACK_TONGUES = [15, 21, 18, 26, 20, 27, 22, 25, 19, 26, 16, 21, 14];
const FRONT_TONGUES = [11, 15, 13, 19, 15, 20, 16, 18, 14, 17, 11];

// x, y, radius, colour
const EMBERS = [
  [34, -2, 2.2, "#fcd34d"],
  [52, -6, 1.8, "#ffedd5"],
  [66, -1, 2, "#ff9a9a"],
  [20, 8, 1.8, "#fb923c"],
  [78, 0, 1.6, "#fcd34d"]
] as const;

const ember = ([cx, cy, r, fill]: (typeof EMBERS)[number], index: number) =>
  moving("ember", el("circle", { cx, cy, r, fill }), [0, 1, 2, 1, 0][index]);

const flameGradient = (id: string, from: string, to: string) =>
  el(
    "linearGradient",
    { id, x1: 0, y1: 1, x2: 0, y2: 0 },
    el("stop", { offset: 0, stopColor: from }),
    el("stop", { offset: 1, stopColor: to })
  );

const bolt = () => {
  const [x, y] = point(50, 50, 37, -126);
  const flash = el("path", {
    d: "M2 -6L-2.6 1L.4 1L-1.6 6L3.4 -1.6L.3 -1.6Z",
    fill: "#fde68a",
    stroke: DARK,
    strokeWidth: 0.5
  });
  return el(
    "g",
    { transform: `translate(${x} ${y}) scale(2.8)` },
    moving("pulse", flash)
  );
};

const haloRay = (index: number) =>
  placed(
    50,
    50,
    index * 45 + 22.5,
    el("path", {
      d: "M-2.8 -40L0 -49.5L2.8 -40Z",
      fill: "#fde68a",
      opacity: 0.7
    })
  );

const haloEllipse = (
  rx: number,
  ry: number,
  stroke: string,
  strokeWidth: number
) =>
  el("ellipse", {
    cx: 50,
    cy: 10,
    rx,
    ry,
    fill: "none",
    stroke,
    strokeWidth
  });

export const SHOP_FRAME_LOOKS: Record<string, FrameLook> = {
  "doomscroll-ring": {
    name: "Doomscroll Ring",
    motif: "scroll-track",
    metal: "#7b8794",
    shade: 0.15,
    base: disc(34),
    ring: (paint) => ring(34, 4, paint("metal")),
    fine: () =>
      el(
        Fragment,
        null,
        each(
          [
            [112, 166],
            [14, 68]
          ],
          scrollTrack
        ),
        each([128, 152, 52, 28], scrollChevron)
      )
  },
  "rizz-glow": {
    name: "Rizz Glow",
    motif: "neon-sparkles",
    metal: "#5eead4",
    halo: ["#2dd4bf", "#2dd4bf"],
    back: (paint) => moving("breath", glow(paint)),
    base: disc(37),
    ring: (paint) => ring(37, 7, paint("metal")),
    front: () =>
      el(
        Fragment,
        null,
        ring(37, 2.2, "#ccfbf1"),
        moving("twinkle", sparkleAt(30))
      ),
    fine: () =>
      each([150, 270], (clock, i) => moving("twinkle", sparkleAt(clock), i + 1))
  },
  "gigachad-gold": {
    name: "Gigachad Gold",
    motif: "laurel",
    metal: "#fcd34d",
    halo: ["#fcd34d", "#fcd34d"],
    crest: "upperRight",
    shine: true,
    back: (paint) => glow(paint),
    base: disc(38),
    ring: (paint) =>
      el(
        Fragment,
        null,
        ring(38, 6, paint("metal")),
        ring(31.5, 2.4, paint("metal"))
      ),
    fine: (paint) =>
      el(
        Fragment,
        null,
        each(LEAVES, (leaf) => laurelLeaf(leaf, paint)),
        el("path", {
          d: "M42 12L50 5L58 12M42 16.5L50 9.5L58 16.5",
          fill: "none",
          stroke: paint("metal"),
          strokeWidth: 2.4,
          strokeLinecap: "round",
          strokeLinejoin: "round"
        })
      )
  },
  "brainrot-flame": {
    name: "Brainrot Flame",
    motif: "flames",
    metal: "#ff5722",
    halo: ["#ff5722", "#ff9a9a"],
    crest: "upperRight",
    defs: (id) =>
      el(
        Fragment,
        null,
        flameGradient(id("flame-back"), "#dc2626", "#f9a8d4"),
        flameGradient(id("flame-front"), "#ff5722", "#fde68a")
      ),
    back: (paint) =>
      el(
        Fragment,
        null,
        moving("glow", glow(paint)),
        each(BACK_TONGUES, (height, i) =>
          tongue(
            -120 + i * 20,
            [height, 7.5],
            paint("flame-back"),
            (i % 4) * 0.4
          )
        ),
        each(FRONT_TONGUES, (height, i) =>
          tongue(
            -110 + i * 22,
            [height, 6],
            paint("flame-front"),
            ((i + 2) % 4) * 0.4
          )
        )
      ),
    base: disc(34),
    ring: (paint) => ring(34, 5, paint("metal")),
    front: () => ring(31.3, 0.8, "#fde68a"),
    fine: () => each(EMBERS, ember)
  },
  "level-20": {
    name: "Streak Ring",
    motif: "streak-segments",
    metal: "#4ade80",
    base: disc(37),
    ring: (paint) =>
      each(range(5), (i) =>
        el("path", {
          d: arc(37, -45 + i * 72, -63 + (i + 1) * 72),
          fill: "none",
          stroke: paint("metal"),
          strokeWidth: 7,
          strokeLinecap: "round"
        })
      ),
    front: bolt
  },
  "level-50": {
    name: "Fifty Halo",
    motif: "floating-halo",
    metal: "#ffffff",
    halo: ["#fcd34d", "#fcd34d"],
    crest: "upperRight",
    defs: (id) => metalDefs(id("gold"), GOLD),
    fineBack: () => each(range(8), haloRay),
    back: (paint) => glow(paint, 0.6),
    base: disc(36),
    ring: (paint) => ring(36, 3.2, paint("metal")),
    front: (paint) =>
      moving(
        "bob",
        el(
          Fragment,
          null,
          // The halo itself is gold, the ring under it is white.
          haloEllipse(17, 4.6, paint("gold"), 2),
          haloEllipse(13, 3, "#fff7d6", 1)
        )
      )
  }
};

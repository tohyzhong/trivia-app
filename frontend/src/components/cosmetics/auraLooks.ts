// The six name auras: the name's colours and the energy shapes drawn with it.
import { createElement as el, Fragment, type ReactNode } from "react";
import {
  each,
  inPhase,
  moving,
  placed,
  point,
  prismDefs,
  range,
  ring,
  round,
  spark,
  type Paint
} from "./shapes";

type Layer = (paint: Paint) => ReactNode;

export interface AuraLook {
  name: string;
  /** The name's gradient, from left to right. */
  stops: string[];
  /**
   * The dark backing under the name, as opaque as it takes for every stop to read over the
   * lightest shape that can pass behind.
   */
  backing: string;
  /** Gradients and filters of this aura's shapes. */
  defs?: (id: (name: string) => string) => ReactNode;
  /** Around the avatar, whose ring has radius 19 around 50, 50. */
  around?: Layer;
  /** Behind the name, on a 200 by 40 canvas stretched to the row. */
  along?: Layer;
  /** Bands behind the name: a modifier class, the wave it is cut to and its effect. */
  ribbons?: { band: string; clip: string; effect: string }[];
  /** The effect on the name's own colours. */
  nameEffect?: string;
  /** Small marks on the name itself. */
  ornament?: ReactNode;
}

type Stop = [offset: number, colour: string, opacity: number];

const stops = (list: Stop[]) =>
  each(list, ([offset, stopColor, stopOpacity]) =>
    el("stop", { offset, stopColor, stopOpacity })
  );

const radial = (id: string, list: Stop[]) =>
  el("radialGradient", { id }, stops(list));

/** A gradient from the bottom of a shape to its top. */
const rising = (id: string, list: Stop[]) =>
  el("linearGradient", { id, x1: 0, y1: 1, x2: 0, y2: 0 }, stops(list));

const blur = (id: string) =>
  el(
    "filter",
    { id, x: "-30%", y: "-80%", width: "160%", height: "260%" },
    el("feGaussianBlur", { stdDeviation: 1.6 })
  );

/** A lit edge on the avatar. */
const rim = (paint: Paint, outer: string, inner: string) =>
  el(
    Fragment,
    null,
    el("circle", {
      cx: 50,
      cy: 50,
      r: 22,
      fill: "none",
      stroke: outer,
      strokeWidth: 3.2,
      opacity: 0.55,
      filter: paint("blur")
    }),
    ring(21, 1.5, inner, 0.95)
  );

const flame = ([x, tip, width]: number[], fill: string) =>
  el("path", {
    d: `M${x - width} 56C${x - width} 42 ${round(x - width * 0.25)} ${tip + 11} ${x} ${tip}C${round(x + width * 0.25)} ${tip + 11} ${x + width} 42 ${x + width} 56Z`,
    fill
  });

/** A leaf-shaped streak of mist with a light edge, pointed at both ends. */
const wisp = (
  [x, y, length, height]: number[],
  fill: string,
  opacity: number
) =>
  el("path", {
    d: `M${x} ${y}C${round(x + length * 0.3)} ${round(y - height)} ${round(x + length * 0.7)} ${round(y - height * 0.8)} ${x + length} ${round(y - height * 0.2)}C${round(x + length * 0.7)} ${round(y + height * 0.3)} ${round(x + length * 0.3)} ${round(y + height * 0.9)} ${x} ${y}Z`,
    fill,
    fillOpacity: opacity,
    stroke: "#ecfeff",
    strokeOpacity: 0.9,
    strokeWidth: 1,
    vectorEffect: "non-scaling-stroke"
  });

const boltLine = (
  points: string,
  stroke: string,
  strokeWidth: number,
  opacity?: number
) =>
  el("polyline", {
    points,
    fill: "none",
    stroke,
    strokeWidth,
    strokeLinejoin: "round",
    opacity,
    vectorEffect: "non-scaling-stroke"
  });

const bolt = ([points, width, delay]: readonly [string, number, number]) =>
  moving(
    "flicker",
    el(
      Fragment,
      null,
      boltLine(points, "#8b5cf6", width * 3, 0.4),
      boltLine(points, "#ede9fe", width)
    ),
    delay
  );

/** A wave across the whole width, as the clip path of a ribbon. */
const wave = (amplitude: number, width: number, phase: number) => {
  const edge = (side: number) =>
    range(41).map((step) => {
      const x = step * 2.5;
      const y = 50 + amplitude * Math.sin((x / 25) * Math.PI + phase);
      return `${x}% ${round(y + side * (width / 2))}%`;
    });
  return `polygon(${[...edge(-1), ...edge(1).reverse()].join(",")})`;
};

const sparkAt = (radius: number, size: number) => (angle: number) => {
  const [x, y] = point(50, 50, radius, angle);
  return spark(x, y, size);
};

const ray = (index: number) =>
  placed(
    50,
    50,
    index * 30,
    el("path", {
      d: "M-2.4 -22L0 -36L2.4 -22Z",
      fill: ["#f0abfc", "#67e8f9", "#ffffff"][index % 3],
      opacity: 0.7
    })
  );

const nameMark = (className: string, delay?: number) =>
  el("span", {
    className,
    style: inPhase(delay),
    "data-ornament": true,
    "aria-hidden": true
  });

/** Clouds of mist, each drifting from its own moment on. */
const mist = (clouds: number[][], fill: string, opacity: number) =>
  each(clouds, ([delay, ...cloud]) =>
    moving("mist", wisp(cloud, fill, opacity), delay)
  );

export const AURA_LOOKS: Record<string, AuraLook> = {
  "lowkey-lime": {
    name: "Lowkey Lime",
    stops: ["#a3e635", "#d9f99d", "#a3e635"],
    backing: "rgba(49,77,17,0.88)",
    defs: (id) =>
      radial(id("glow"), [
        [0, "#a3e635", 0.6],
        [1, "#a3e635", 0]
      ]),
    along: (paint) =>
      el("ellipse", { cx: 70, cy: 35, rx: 66, ry: 5, fill: paint("glow") }),
    ornament: nameMark("cosmetic-spark")
  },
  "sigma-cyan": {
    name: "Sigma Cyan",
    stops: ["#22d3ee", "#cffafe", "#22d3ee"],
    backing: "rgba(15,67,82,0.91)",
    defs: (id) => blur(id("blur")),
    around: (paint) =>
      el(
        Fragment,
        null,
        rim(paint, "#22d3ee", "#cffafe"),
        moving("twinkle", spark(74, 28, 4.5)),
        moving("twinkle", spark(28, 72, 3.5), 1),
        moving("twinkle", spark(80, 66, 3), 2)
      ),
    along: () =>
      el(
        Fragment,
        null,
        mist(
          [
            [0, 28, 13, 62, 7],
            [-2, 58, 29, 72, 6],
            [-4, 102, 17, 66, 7],
            [-1, 138, 31, 50, 6]
          ],
          "#67e8f9",
          0.55
        ),
        mist(
          [
            [-3, 44, 18, 42, 4],
            [-5, 84, 25, 46, 4],
            [-1, 118, 11, 40, 4],
            [-2, 148, 22, 36, 3.5]
          ],
          "#cffafe",
          0.85
        ),
        moving("glint", spark(112, 8, 4)),
        moving("glint", spark(178, 19, 3.4), 2)
      )
  },
  "aura-orange": {
    name: "Aura Orange",
    stops: ["#fdba74", "#fcd34d", "#fdba74"],
    backing: "rgba(118,43,17,0.89)",
    defs: (id) =>
      el(
        Fragment,
        null,
        blur(id("blur")),
        rising(id("flame"), [
          [0, "#ea580c", 0.9],
          [0.6, "#fb923c", 0.9],
          [1, "#fcd34d", 0.9]
        ]),
        rising(id("streak"), [
          [0, "#fdba74", 0.9],
          [1, "#fb923c", 0]
        ])
      ),
    around: (paint) =>
      el(
        Fragment,
        null,
        rim(paint, "#fb923c", "#fdba74"),
        each(
          [
            [50, 15, 9],
            [37, 23, 7.5],
            [63, 23, 7.5],
            [26, 33, 6],
            [74, 33, 6]
          ],
          (tongue, i) => moving("flick", flame(tongue, paint("flame")), i * 0.3)
        ),
        each(
          [
            [50, 25, 5.5],
            [41, 31, 5],
            [59, 31, 5]
          ],
          (tongue, i) =>
            moving("flick", flame(tongue, "#fde68a"), i * 0.4 + 0.2)
        )
      ),
    along: (paint) =>
      each(range(13), (i) => {
        const x = 36 + i * 12.5;
        const height = 14 + ((i * 7) % 13);
        const streak = el("polygon", {
          points: `${x},40 ${round(x + 3.4)},40 ${round(x + 1.7)},${40 - height}`,
          fill: paint("streak")
        });
        return moving("rise", streak, -i * 0.5);
      })
  },
  "mythic-magenta": {
    name: "Mythic Magenta",
    stops: ["#f0abfc", "#c4b5fd", "#67e8f9", "#f0abfc"],
    backing: "rgba(97,31,148,0.93)",
    defs: (id) =>
      el(
        Fragment,
        null,
        radial(id("glow"), [
          [0.4, "#e879f9", 0.7],
          [1, "#e879f9", 0]
        ]),
        prismDefs(id("prism"))
      ),
    around: (paint) =>
      el(
        Fragment,
        null,
        el("circle", { cx: 50, cy: 50, r: 36, fill: paint("glow") }),
        moving("spin", each(range(12), ray)),
        ring(21, 2, paint("prism")),
        moving("orbit", each([0, 90, 180, 270], sparkAt(28, 3.6))),
        moving("orbit-back", each([20, 80, 140, 200, 260, 320], sparkAt(34, 2)))
      ),
    ribbons: [
      { band: "wide", clip: wave(22, 24, 0), effect: "ribbon" },
      { band: "thin", clip: wave(22, 10, 1.6), effect: "ribbon" },
      { band: "shine", clip: wave(22, 24, 0), effect: "rshine" }
    ],
    nameEffect: "shift"
  },
  "level-10": {
    name: "Pocket Change",
    stops: ["#fde68a", "#fef3c7", "#fde68a"],
    backing: "rgba(130,72,21,0.88)",
    defs: (id) =>
      radial(id("glow"), [
        [0.4, "#fcd34d", 0.5],
        [1, "#fcd34d", 0]
      ]),
    around: (paint) =>
      el(
        Fragment,
        null,
        el("circle", { cx: 50, cy: 50, r: 30, fill: paint("glow") }),
        each([-72, -42, -12], (angle, i) => {
          const [cx, cy] = point(50, 50, 27, angle);
          const coin = el("ellipse", {
            cx,
            cy,
            rx: 5,
            ry: 5,
            fill: "#fcd34d",
            stroke: "#92400e",
            strokeWidth: 1
          });
          return moving("flip", coin, i * 0.6);
        })
      ),
    ornament: el(
      Fragment,
      null,
      nameMark("cosmetic-fx-flip cosmetic-coin cosmetic-coin--before"),
      nameMark("cosmetic-fx-flip cosmetic-coin cosmetic-coin--after", 1.2)
    )
  },
  "level-40": {
    name: "Aura Violet",
    stops: ["#c4b5fd", "#ede9fe", "#c4b5fd"],
    backing: "rgba(87,33,171,0.94)",
    defs: (id) => blur(id("blur")),
    around: (paint) =>
      el(
        Fragment,
        null,
        rim(paint, "#8b5cf6", "#c4b5fd"),
        moving(
          "flicker",
          each(
            [
              "M68 38L74 33L72 28L78 24",
              "M70 55L77 57L75 63L81 66",
              "M35 36L29 32L31 27L25 23"
            ],
            (d) =>
              el("path", {
                d,
                fill: "none",
                stroke: "#ede9fe",
                strokeWidth: 1.5,
                strokeLinejoin: "round"
              })
          ),
          0.3
        )
      ),
    along: () =>
      each(
        [
          ["14,22 36,11 52,26 74,9 98,25 122,8 148,24 176,11 198,21", 2, 0],
          ["14,20 30,32 55,20 80,33 108,21 134,34 160,22 190,30", 2, 1.4],
          ["74,9 86,2 96,7", 1.4, 0.7],
          ["122,8 134,1 146,5", 1.4, 2]
        ] as const,
        bolt
      )
  }
};

// The drawing primitives of the cosmetic looks, on a 100 by 100 canvas centred on 50, 50.
import { createElement as el, Fragment, type ReactNode } from "react";

/** The url of one of this avatar's own gradients. */
export type Paint = (name: string) => string;

/** The dark under every ring, and the edge around small motifs. */
export const DARK = "#1b2026";

export const round = (value: number): number => Math.round(value * 10) / 10;

export const point = (
  cx: number,
  cy: number,
  radius: number,
  degrees: number
): [number, number] => [
  round(cx + radius * Math.cos((degrees * Math.PI) / 180)),
  round(cy + radius * Math.sin((degrees * Math.PI) / 180))
];

export const range = (length: number): number[] =>
  Array.from({ length }, (_, index) => index);

/** A list of shapes, keyed by position: the lists of a look never change order. */
export const each = <T>(
  items: readonly T[],
  draw: (item: T, index: number) => ReactNode
): ReactNode =>
  items.map((item, index) => el(Fragment, { key: index }, draw(item, index)));

export const polygonPoints = (sides: number, radius: number, turn = -90) =>
  range(sides)
    .map((i) => point(50, 50, radius, turn + (i * 360) / sides).join(","))
    .join(" ");

export const starPoints = (
  tips: number,
  outer: number,
  inner: number,
  cx = 50,
  cy = 50
) =>
  range(2 * tips)
    .map((i) =>
      point(cx, cy, i % 2 ? inner : outer, -90 + (i * 180) / tips).join(",")
    )
    .join(" ");

/** The path of an arc of the given radius, clockwise from one angle to another. */
export const arc = (radius: number, from: number, to: number): string => {
  const start = point(50, 50, radius, from).join(" ");
  const end = point(50, 50, radius, to).join(" ");
  const large = to - from > 180 ? 1 : 0;
  return `M${start}A${radius} ${radius} 0 ${large} 1 ${end}`;
};

export const ring = (
  radius: number,
  width: number,
  stroke: string,
  opacity?: number
) =>
  el("circle", {
    cx: 50,
    cy: 50,
    r: radius,
    fill: "none",
    stroke,
    strokeWidth: width,
    opacity
  });

export const disc = (radius: number, fill = DARK) =>
  el("circle", { cx: 50, cy: 50, r: radius, fill });

/** The soft glow behind a frame, filled with the avatar's `halo` gradient. */
export const glow = (paint: Paint, opacity?: number) =>
  el("circle", { cx: 50, cy: 50, r: 49, fill: paint("halo"), opacity });

export const placed = (x: number, y: number, turn: number, body: ReactNode) =>
  el("g", { transform: `translate(${x} ${y}) rotate(${turn})` }, body);

/**
 * Staggers a loop: always by starting part of the way through, so it moves from the moment it is
 * drawn, also when that is after a question opened.
 */
export const inPhase = (delay = 0) =>
  delay ? { animationDelay: `${-Math.abs(delay)}s` } : undefined;

/** Shapes that move as one, by the stylesheet's `cosmetic-fx-<effect>`. */
export const moving = (effect: string, body: ReactNode, delay?: number) =>
  el("g", { className: `cosmetic-fx-${effect}`, style: inPhase(delay) }, body);

/** A four-point sparkle. */
export const spark = (x: number, y: number, size: number) =>
  el("path", {
    d: `M${x} ${y - size}Q${x} ${y} ${x + size} ${y}Q${x} ${y} ${x} ${y + size}Q${x} ${y} ${x - size} ${y}Q${x} ${y} ${x} ${y - size}Z`,
    fill: "#fff",
    stroke: DARK,
    strokeWidth: 0.5
  });

/** A round stud or gem seat with the frame's metal and a dark edge. */
export const stud = (
  x: number,
  y: number,
  radius: number,
  paint: Paint,
  edge = 0.8
) =>
  el("circle", {
    cx: x,
    cy: y,
    r: radius,
    fill: paint("metal"),
    stroke: DARK,
    strokeWidth: edge
  });

/** The rainbow of the top prestige gem and of the boss emblem. */
export const prismDefs = (id: string) =>
  el(
    "linearGradient",
    { id, x1: 0, y1: 0, x2: 1, y2: 1 },
    each(["#f0abfc", "#67e8f9", "#fde68a", "#f0abfc"], (colour, i) =>
      el("stop", { offset: i / 3, stopColor: colour })
    )
  );

export const GOLD = "#fcd34d";

/** A colour moved a share of the way to another, both as #rrggbb. */
const mix = (colour: string, towards: string, share: number): string =>
  "#" +
  [1, 3, 5]
    .map((at) => {
      const from = parseInt(colour.slice(at, at + 2), 16);
      const to = parseInt(towards.slice(at, at + 2), 16);
      return Math.round(from + (to - from) * share)
        .toString(16)
        .padStart(2, "0");
    })
    .join("");

/** A metal in one colour: a light edge, the colour, a shadow and a reflected light. */
export const metalDefs = (id: string, colour: string, shade = 0.45) =>
  el(
    "linearGradient",
    { id, x1: 0, y1: 0, x2: 1, y2: 1 },
    each(
      [
        [0, mix(colour, "#ffffff", 0.6)],
        [0.35, colour],
        [0.7, mix(colour, "#000000", shade)],
        [1, mix(colour, "#ffffff", 0.25)]
      ] as const,
      ([offset, stopColor]) => el("stop", { offset, stopColor })
    )
  );

import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import Aura from "../../src/components/cosmetics/Aura";
import { AURA_LOOKS } from "../../src/components/cosmetics/auraLooks";
import { FRAME_LOOKS } from "../../src/components/cosmetics/cosmeticLooks";
import { rulesOf, squashed, stylesheets } from "./stylesheets";
import CosmeticAvatar from "../../src/components/cosmetics/CosmeticAvatar";

// The accepted sketch's two lists: continuous motion, and motion that starts abruptly,
// flickers, sweeps or appears and vanishes. Its two colour turns are a `glow` of opacity here.
const SMOOTH = [
  "bob",
  "breath",
  "ember",
  "flick",
  "flip",
  "glow",
  "mist",
  "orbit",
  "pulse",
  "ribbon",
  "rise",
  "shift",
  "spin"
];
const SUDDEN = ["flicker", "glint", "rshine", "shine", "twinkle"];

// What moves in each item. `orbit-back` is the orbit run backwards.
const FRAMES = [
  ["doomscroll-ring", []],
  ["rizz-glow", ["breath", "twinkle"]],
  ["gigachad-gold", ["shine"]],
  ["brainrot-flame", ["ember", "flick", "glow"]],
  ["level-20", ["pulse"]],
  ["level-50", ["bob"]],
  ["prestige-1", []],
  ["prestige-2", []],
  ["prestige-3", []],
  ["prestige-4", ["shine"]],
  ["prestige-5", ["shine"]],
  ["prestige-6", ["shine"]],
  ["prestige-7", ["twinkle"]],
  ["prestige-8", []],
  ["prestige-9", ["twinkle"]],
  ["prestige-10", ["glow", "spin"]]
];
const AURAS = [
  ["lowkey-lime", []],
  ["sigma-cyan", ["glint", "mist", "twinkle"]],
  ["aura-orange", ["flick", "rise"]],
  [
    "mythic-magenta",
    ["orbit", "orbit-back", "ribbon", "rshine", "shift", "spin"]
  ],
  ["level-10", ["flip"]],
  ["level-40", ["flicker"]]
];

const effectsOf = (element) => {
  const { container } = render(element);
  const names = [...container.querySelectorAll("[class*='cosmetic-fx-']")].map(
    (node) => /cosmetic-fx-([a-z-]+)/.exec(node.getAttribute("class"))[1]
  );
  return [...new Set(names)].sort();
};

describe("what moves in each item", () => {
  it("has an expectation for every frame and aura of the tables", () => {
    const ids = (list) => list.map(([id]) => id).sort();

    expect(ids(FRAMES)).toEqual(Object.keys(FRAME_LOOKS).sort());
    expect(ids(AURAS)).toEqual(Object.keys(AURA_LOOKS).sort());
  });

  it.each(FRAMES)("moves %s by %j", (frame, effects) => {
    expect(effectsOf(<CosmeticAvatar size={96} frame={frame} />)).toEqual(
      effects
    );
  });

  it.each(AURAS)("moves the %s aura by %j", (aura, effects) => {
    const avatar = { size: 48 };

    expect(effectsOf(<Aura name="kai" aura={aura} avatar={avatar} />)).toEqual(
      effects
    );
  });
});

const { css } = stylesheets.find(({ name }) => name === "cosmetics.css");

const keyframes = [
  ...css.matchAll(/@keyframes ([\w-]+) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)
].map(([, name, body]) => ({ name, body }));

const animations = [...css.matchAll(/\banimation[\w-]*\s*:\s*([^;]+);/g)].map(
  ([, value]) => squashed(value)
);

// The marker is said twice, by the variable that can switch it off and by the name, and they
// must agree.
const MARKED =
  /^var\( ?--cosmetic-(smooth|sudden), \1-([a-z]+) ([\d.]+)s (?:linear|ease-in-out|ease-out) infinite(?: reverse)? ?\)$/;

describe("loops in phase from the moment they are drawn", () => {
  it("starts every staggered loop part of the way through, never later", () => {
    const delays = [
      ...FRAMES.map(([frame]) => <CosmeticAvatar size={96} frame={frame} />),
      ...AURAS.map(([aura]) => (
        <Aura name="kai" aura={aura} avatar={{ size: 48 }} />
      ))
    ].flatMap((element) =>
      [...render(element).container.querySelectorAll("[style]")]
        .map((node) => node.style.animationDelay)
        .filter(Boolean)
    );

    expect(delays.length).toBeGreaterThan(0);
    for (const delay of delays) expect(parseFloat(delay)).toBeLessThan(0);
  });
});

describe("the motion markers", () => {
  it("marks every animation as smooth or sudden, as the sketch does", () => {
    expect(keyframes.map(({ name }) => name).sort()).toEqual(
      [
        ...SMOOTH.map((name) => `smooth-${name}`),
        ...SUDDEN.map((name) => `sudden-${name}`)
      ].sort()
    );
    expect(animations.length).toBeGreaterThanOrEqual(keyframes.length);
    for (const animation of animations) expect(animation).toMatch(MARKED);
  });

  it("loops every animation in 3 to 8 seconds", () => {
    for (const animation of animations) {
      const seconds = Number(MARKED.exec(animation)?.[3]);
      expect(seconds).toBeGreaterThanOrEqual(3);
      expect(seconds).toBeLessThanOrEqual(8);
    }
  });

  it("animates only transform, opacity and the gradient's position", () => {
    const properties = keyframes.flatMap(({ body }) =>
      [...body.matchAll(/([\w-]+)\s*:/g)].map(([, property]) => property)
    );

    expect([...new Set(properties)].sort()).toEqual([
      "background-position",
      "opacity",
      "transform"
    ]);
  });
});

it("declares no animation for a cosmetic outside the marked stylesheet", () => {
  const found = stylesheets
    .filter(({ name }) => name !== "cosmetics.css")
    .flatMap(({ name, css }) =>
      rulesOf(css)
        .filter(
          (rule) =>
            /^cosmetic/.test(name) || rule.selector.includes(".cosmetic-")
        )
        .filter((rule) => /\banimation[\w-]*\s*:/.test(rule.body))
        .map((rule) => `${name}: ${rule.selector}`)
    );
  const keyframed = stylesheets
    .filter(({ name }) => /^cosmetic\w+\.css$/.test(name))
    .filter(({ name }) => name !== "cosmetics.css")
    .filter(({ css }) => css.includes("@keyframes"));

  expect(found).toEqual([]);
  expect(keyframed).toEqual([]);
});

/** The custom properties the rule of exactly this selector list turns off. */
const stopped = (selectors) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, list]) => squashed(list).split(", ").includes(selectors))
    .flatMap(([, , body]) =>
      [...body.matchAll(/--cosmetic-(smooth|sudden): none/g)].map(
        ([, kind]) => kind
      )
    )
    .sort();

describe("where motion stops", () => {
  it.each([
    [':root[data-cosmetic-effects="calm"]', ["sudden"]],
    ["[data-question-open]", ["sudden"]],
    [':root[data-cosmetic-effects="off"]', ["smooth", "sudden"]],
    ["[data-question-open] .question-display-container", ["smooth", "sudden"]]
  ])("stops under %s: %j", (selector, kinds) => {
    expect(stopped(selector)).toEqual(kinds);
  });

  it("stops everything for a viewer who asks for reduced motion", () => {
    const reduced =
      /@media \(prefers-reduced-motion: reduce\) \{\s*:root \{([^}]*)\}/.exec(
        css
      )?.[1];

    expect(reduced).toContain("--cosmetic-smooth: none");
    expect(reduced).toContain("--cosmetic-sudden: none");
  });
});

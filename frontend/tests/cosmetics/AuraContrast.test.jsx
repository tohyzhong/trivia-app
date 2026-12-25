import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import Aura from "../../src/components/cosmetics/Aura";
import { AURA_LOOKS } from "../../src/components/cosmetics/auraLooks";
import { contrast, luminance } from "./contrast";
import { drawnShapes } from "./drawn";
import { declarationsOf, rulesOf, stylesheets } from "./stylesheets";

// The lobby panel grey.
const PANEL = [68, 68, 68];

const COLOUR = /#[0-9a-f]{6}|#[0-9a-f]{3}\b|rgba?\([^)]*\)/gi;

/** Red, green, blue and opacity of #rgb, #rrggbb, rgb() or rgba(). */
const channels = (colour) => {
  if (!/^(#|rgba?\()/.test(colour))
    throw new Error(`Cannot read the colour ${colour}`);
  if (!colour.startsWith("#")) {
    const [r, g, b, a = 1] = colour.match(/[\d.]+/g).map(Number);
    return [r, g, b, a];
  }
  const hex = colour.length === 4 ? colour.replace(/[^#]/g, "$&$&") : colour;
  return [...hex.match(/[0-9a-f]{2}/gi).map((pair) => parseInt(pair, 16)), 1];
};

const over = ([r, g, b, a], under) =>
  [r, g, b].map((top, i) => Math.round(a * top + (1 - a) * under[i]));

const rgb = (colour) => `rgb(${colour.join(",")})`;

const attribute = (node, name) => Number(node.getAttribute(name) ?? 1);

/** The colours one shape's fill and stroke can put down, with their opacity. */
const shapeColours = (shape, field) =>
  ["fill", "stroke"].flatMap((paint) => {
    const value = shape.getAttribute(paint);
    if (!value || value === "none") return [];
    const opacity =
      attribute(shape, "opacity") * attribute(shape, `${paint}-opacity`);
    const id = /^url\(#(.+)\)$/.exec(value)?.[1];
    if (!id) return [[...channels(value).slice(0, 3), opacity]];
    const gradient = [...field.querySelectorAll("[id]")].find(
      (node) => node.id === id
    );
    return [...gradient.querySelectorAll("stop")].map((stop) => [
      ...channels(stop.getAttribute("stop-color")).slice(0, 3),
      opacity * attribute(stop, "stop-opacity")
    ]);
  });

/** The colours of a ribbon or an ornament, which the stylesheet paints. */
const paintedColours = (node) => {
  const colours = [...node.classList].flatMap((name) => {
    const { background = "", opacity = 1 } = declarationsOf(`.${name}`);
    return (background.match(COLOUR) ?? []).map((colour) => {
      const [r, g, b, a] = channels(colour);
      return [r, g, b, a * opacity];
    });
  });
  if (!colours.length) throw new Error(`No colour for ${node.className}`);
  return colours;
};

/**
 * The lightest the ground behind the backing can get: every shape, ribbon and ornament of the
 * aura laid over the panel, wherever it lightens what is there.
 */
const lightestBehind = (container) => {
  const field = container.querySelector(".cosmetic-aura-field");
  const layers = [
    ...drawnShapes(field).map((shape) => shapeColours(shape, field)),
    // the ribbons, and whatever stands on the name besides its backing and letters
    ...[
      ...container.querySelectorAll(
        "[data-ribbon], .cosmetic-aura-name > :not(.cosmetic-aura-backing, .cosmetic-aura-letters)"
      )
    ].map(paintedColours)
  ];
  return layers.reduce(
    (under, colours) =>
      colours
        .map((colour) => over(colour, under))
        .reduce(
          (light, next) =>
            luminance(rgb(next)) > luminance(rgb(light)) ? next : light,
          under
        ),
    PANEL
  );
};

/** Each stop's lowest ratio: on the panel, and on the backing over the lightest ground. */
const ratios = (aura) => {
  const { container } = render(
    <Aura name="kai" aura={aura} avatar={{ size: 128 }} />
  );
  const { style } = container.querySelector(".cosmetic-aura-name");
  const backing = declarationsOf(".cosmetic-aura-backing").background.replace(
    "var(--cosmetic-backing)",
    style.getPropertyValue("--cosmetic-backing")
  );
  const ground = over(
    channels(/rgba\([^()]*\)/.exec(backing)[0]),
    lightestBehind(container)
  );
  return style
    .getPropertyValue("--cosmetic-name-gradient")
    .match(COLOUR)
    .map((stop) => ({
      stop,
      panel: contrast(stop, rgb(PANEL)),
      backing: contrast(stop, rgb(ground))
    }));
};

describe("4.5 to 1 for every stop of every aura name", () => {
  it.each(["hsl(0 0% 100%)", "white", "currentColor"])(
    "refuses a colour written as %s, which it would misread",
    (colour) => {
      expect(() => channels(colour)).toThrow(colour);
    }
  );

  // The figures below read the backing's colour alone: nothing else may thin or tint it.
  it("has a backing that nothing but its colour changes", () => {
    const declared = stylesheets
      .flatMap(({ css }) => rulesOf(css))
      .filter((rule) => rule.selector.includes(".cosmetic-aura-backing"))
      .flatMap((rule) => rule.body.split(";"))
      .map((line) => line.split(":")[0].trim());

    expect(declared).toContain("background");
    expect(declared).not.toEqual(
      expect.arrayContaining([
        expect.stringMatching(/opacity|filter|blend-mode/)
      ])
    );
  });

  it.each(Object.keys(AURA_LOOKS))("holds for %s", (aura) => {
    const stops = ratios(aura);

    expect(stops.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...stops.map((stop) => stop.panel))).toBeGreaterThanOrEqual(
      4.5
    );
    expect(
      Math.min(...stops.map((stop) => stop.backing))
    ).toBeGreaterThanOrEqual(4.5);
  });
});

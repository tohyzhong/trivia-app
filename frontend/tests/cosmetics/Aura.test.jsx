import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import Aura from "../../src/components/cosmetics/Aura";
import { AURA_LOOKS } from "../../src/components/cosmetics/auraLooks";
import { drawnShapes } from "./drawn";

// How many shapes, ribbons and name marks each aura is drawn with: a smoke check, so that an
// aura cannot lose most of itself unseen.
const PIECES = {
  "lowkey-lime": 2,
  "sigma-cyan": 15,
  "aura-orange": 23,
  "mythic-magenta": 27,
  "level-10": 6,
  "level-40": 13
};

const IDS = Object.keys(AURA_LOOKS);

const AVATAR = { size: 48, frame: "rizz-glow" };

const draw = (props) =>
  render(<Aura name="qaplayer5" avatar={AVATAR} {...props} />).container;

const pieces = (container) =>
  drawnShapes(field(container)).length +
  container.querySelectorAll("[data-ribbon], [data-ornament]").length;

/** Every `url(#...)` a shape paints or filters with, and the node that must define it. */
const references = (container) =>
  ["fill", "stroke", "filter"].flatMap((use) =>
    // jsdom's selector engine misses a value that starts with "url(" on `filter`
    [...container.querySelectorAll(`.cosmetic-aura-field [${use}]`)]
      .filter((shape) => shape.getAttribute(use).startsWith("url("))
      .map((shape) => [shape, shape.getAttribute(use).slice(5, -1)])
  );

const field = (container) => container.querySelector(".cosmetic-aura-field");

describe("Aura", () => {
  it("has an expectation for every aura of the table", () => {
    expect(Object.keys(PIECES).sort()).toEqual([...IDS].sort());
  });

  it.each(IDS)("draws %s outside the name's backing", (aura) => {
    const container = draw({ aura });

    expect(pieces(container)).toBe(PIECES[aura]);
    expect(
      container.querySelector(".cosmetic-aura-backing").childElementCount
    ).toBe(0);
  });

  it.each(IDS)("keeps the name of %s as real text", (aura) => {
    const container = draw({ aura });

    expect(container.textContent).toBe("qaplayer5");
    expect(field(container).getAttribute("aria-hidden")).toBe("true");
  });

  it("draws nothing around an avatar that is not there", () => {
    const container = draw({ aura: "sigma-cyan", avatar: undefined });

    expect(container.querySelector("[data-around]")).toBeNull();
    expect(container.querySelector(".cosmetic-avatar")).toBeNull();
    expect(drawnShapes(field(container)).length).toBeGreaterThan(0);
  });

  it.each(["constructor", "lime", "", undefined])(
    "writes the plain name for the aura id %j",
    (aura) => {
      const container = draw({ aura });

      expect(container.textContent).toBe("qaplayer5");
      expect(field(container)).toBeNull();
      expect(container.querySelector(".cosmetic-avatar")).not.toBeNull();
    }
  );

  it("puts what follows the name under it", () => {
    const container = render(
      <Aura name="kai" aura="level-40">
        <b>plate</b>
      </Aura>
    ).container;

    expect(container.querySelector(".cosmetic-aura-text").textContent).toBe(
      "kaiplate"
    );
  });

  it("gives every aura in a list gradients and filters of its own", () => {
    const container = render(
      <>
        {[0, 1].flatMap((row) =>
          IDS.map((aura) => (
            <Aura
              key={`${row}${aura}`}
              name="kai"
              aura={aura}
              avatar={AVATAR}
            />
          ))
        )}
      </>
    ).container;
    const own = [
      ...container.querySelectorAll(".cosmetic-aura-field [id]")
    ].map((node) => node.id);

    expect(new Set(own).size).toBe(own.length);
    const used = references(container);
    expect(used.some(([shape]) => shape.hasAttribute("filter"))).toBe(true);
    for (const [shape, id] of used) {
      const defined = shape
        .closest(".cosmetic-aura-field")
        .querySelectorAll("[id]");
      expect([...defined].map((node) => node.id)).toContain(id);
    }
  });
});

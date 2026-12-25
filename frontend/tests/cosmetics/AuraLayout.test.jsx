import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import Aura from "../../src/components/cosmetics/Aura";
import TitlePlate from "../../src/components/cosmetics/TitlePlate";
import { declarationsOf, rulesOf, stylesheets } from "./stylesheets";

const draw = (props) =>
  render(<Aura name="kai" aura="level-10" {...props} />).container;

describe("a name that does not fit the usual case", () => {
  it("shows a long name in full and lets it wrap inside the row", () => {
    const name = "W".repeat(40);

    expect(draw({ name }).textContent).toBe(name);
    expect(declarationsOf(".cosmetic-aura-name")["overflow-wrap"]).toBe(
      "anywhere"
    );
    for (const box of [".cosmetic-aura", ".cosmetic-aura-text"])
      expect(declarationsOf(box)["min-width"]).toBe("0");
  });

  it("draws the title of the largest endless level and none beyond it", () => {
    const plate = (title) => render(<TitlePlate title={title} />).container;

    expect(plate("title-999900").textContent).toBe("Rizz Master 999900");
    expect(plate("title-1000000").innerHTML).toBe("");
  });

  it("lets a title wrap inside its plate where the row is narrow", () => {
    const plate = declarationsOf(".cosmetic-plate");

    expect(plate["max-width"]).toBe("100%");
    expect(plate["min-height"]).toBe("24px");
    // A badge, not a card: its spacing is its children's.
    expect(plate.padding).toBeUndefined();
    expect(Object.keys(plate)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^(height|white-space)$/)])
    );
  });

  it("draws no name, backing or shapes for an empty name", () => {
    const container = draw({ name: "" });

    for (const part of ["field", "name", "backing"])
      expect(container.querySelector(`.cosmetic-aura-${part}`)).toBeNull();
  });

  it("mirrors its marks for a right-to-left name", () => {
    const name = draw({ name: "سلام" }).querySelector(".cosmetic-aura-name");

    expect(name.getAttribute("dir")).toBe("auto");
    for (const mark of [
      ".cosmetic-aura-backing",
      ".cosmetic-spark",
      ".cosmetic-coin--before",
      ".cosmetic-coin--after"
    ])
      expect(Object.keys(declarationsOf(mark))).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(left|right|inset)$/)])
      );
  });
});

describe("the aura's own painting", () => {
  it("keeps the coins off the letters", () => {
    const px = (selector, property) =>
      parseFloat(declarationsOf(selector)[property]);
    const coin = px(".cosmetic-coin", "width");

    // Before the name the coin ends where the letters begin, or earlier.
    expect(
      px(".cosmetic-coin--before", "inset-inline-start") + coin
    ).toBeLessThanOrEqual(0);
    // After it, the coin sits in the room the name keeps at its end (--space-4, 16px).
    expect(declarationsOf(".cosmetic-aura-name")["padding-inline-end"]).toBe(
      "var(--space-4)"
    );
    expect(
      px(".cosmetic-coin--after", "inset-inline-end") + coin
    ).toBeLessThanOrEqual(16);
  });

  it("keeps its shapes behind its own content, whatever holds it", () => {
    expect(declarationsOf(".cosmetic-aura").isolation).toBe("isolate");
  });

  it("writes the name in plain text colour under forced colours", () => {
    const forced = stylesheets
      .map(
        ({ css }) =>
          /@media \(forced-colors: active\) \{([\s\S]*?\})\s*\}/.exec(css)?.[1]
      )
      .filter(Boolean)
      .flatMap(rulesOf)
      .find((rule) => rule.selector === ".cosmetic-aura-letters")?.body;

    expect(forced).toContain("-webkit-text-fill-color: currentcolor");
    expect(forced).toContain("background: none");
  });
});

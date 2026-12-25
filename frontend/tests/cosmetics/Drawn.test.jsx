import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import Aura from "../../src/components/cosmetics/Aura";
import { drawnShapes } from "./drawn";

const SVG = "http://www.w3.org/2000/svg";

/** An aura as drawn, with one more element put into its field. */
const withExtra = (tag, attributes, into = "svg[data-along]") => {
  const { container } = render(<Aura name="kai" aura="sigma-cyan" />);
  const node =
    tag === "span"
      ? document.createElement(tag)
      : document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, value);
  container
    .querySelector(into === "field" ? ".cosmetic-aura-field" : into)
    .appendChild(node);
  return container.querySelector(".cosmetic-aura-field");
};

describe("reading what an aura draws", () => {
  it.each([["rect"], ["line"], ["use"], ["text"], ["image"]])(
    "refuses a %s, which it cannot read",
    (tag) => {
      const field = withExtra(tag, { fill: "#ffffff" });

      expect(() => drawnShapes(field)).toThrow(`<${tag}>`);
    }
  );

  it.each([["fill"], ["stroke"], ["opacity"], ["fill-opacity"], ["style"]])(
    "refuses a group that hands down %s",
    (attribute) => {
      const field = withExtra("g", {
        [attribute]: attribute === "style" ? "fill: white" : "1"
      });

      expect(() => drawnShapes(field)).toThrow("<g>");
    }
  );

  it("refuses an element of the page that is not a ribbon", () => {
    const field = withExtra("span", {}, "field");

    expect(() => drawnShapes(field)).toThrow("<span>");
  });

  it("reads a group that only staggers its loop", () => {
    const field = withExtra("g", { style: "animation-delay: -1s" });

    expect(drawnShapes(field).length).toBeGreaterThan(0);
  });
});

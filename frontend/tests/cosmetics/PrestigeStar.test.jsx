import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import CosmeticAvatar from "../../src/components/cosmetics/CosmeticAvatar";

const draw = (props) =>
  render(<CosmeticAvatar size={96} {...props} />).container;

/** What the star shows: its form, its number, its ornaments. */
const star = (props) => {
  const container = draw(props);
  const node = container.querySelector("[data-star]");
  if (!node) return null;
  const all = (selector) => node.querySelectorAll(selector).length;
  return {
    form: node.dataset.star,
    number: node.querySelector("[data-number]").textContent,
    crowned: all("[data-crown]") === 1,
    pips: all("[data-pip]"),
    ring: all("[data-ring]") === 1,
    count: node.querySelector("[data-count]")?.textContent ?? null
  };
};

const plain = (number) => ({
  form: "star",
  number,
  crowned: false,
  pips: 0,
  ring: false,
  count: null
});
const crowned = (pips, count = null) => ({
  form: "star",
  number: "10",
  crowned: true,
  pips,
  ring: count !== null,
  count
});

describe("the prestige star", () => {
  it.each([0, -1, 2.5, 11, undefined])(
    "is absent at prestige %j",
    (prestige) => {
      expect(star({ prestige, masterLevels: 300 })).toBeNull();
    }
  );

  it.each([1, 3, 9])("reads %i at that prestige", (prestige) => {
    expect(star({ prestige, masterLevels: 300 })).toEqual(
      plain(String(prestige))
    );
  });

  it.each([
    [undefined, 0],
    [99, 0],
    [100, 1],
    [300, 3],
    [499, 4],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
    [-200, 0]
  ])(
    "is crowned after the tenth, %j endless levels giving %i pips",
    (masterLevels, pips) => {
      expect(star({ prestige: 10, masterLevels })).toEqual(crowned(pips));
    }
  );

  it.each([
    [500, 0, "1"],
    [700, 2, "1"],
    [1000, 0, "2"]
  ])(
    "merges five pips into a ring: %i levels give %i pips and count %s",
    (masterLevels, pips, count) => {
      expect(star({ prestige: 10, masterLevels, size: 96 })).toEqual(
        crowned(pips, count)
      );
    }
  );

  it("shows the ring without its count under 96 px", () => {
    expect(star({ prestige: 10, masterLevels: 700, size: 95 })).toEqual({
      ...crowned(2, "1"),
      count: null
    });
  });

  it("is a numbered star from 40 px", () => {
    expect(star({ prestige: 3, size: 40 })).toEqual(plain("3"));
  });

  it.each([
    [3, "P3"],
    [10, "P10"]
  ])("is a small pill under 40 px at prestige %i", (prestige, number) => {
    const pill = star({ prestige, masterLevels: 700, size: 39 });
    expect(pill).toEqual({ ...plain(number), form: "pill" });
  });

  it.each([
    [{ prestige: 3 }, "Rizz Glow frame, NPC title, prestige 3"],
    [
      { prestige: 10, masterLevels: 99 },
      "Rizz Glow frame, NPC title, prestige 10"
    ],
    [
      { prestige: 10, masterLevels: 730 },
      "Rizz Glow frame, NPC title, prestige 10 with 700 Rizz Master levels"
    ]
  ])("is read with the picture: %j", (props, name) => {
    const container = draw({ frame: "rizz-glow", title: "npc", ...props });
    expect(
      container.querySelector('[role="img"]').getAttribute("aria-label")
    ).toBe(name);
    expect(
      container.querySelector("[data-star]").getAttribute("aria-hidden")
    ).toBe("true");
  });
});

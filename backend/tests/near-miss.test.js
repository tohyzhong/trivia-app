import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isNearAnswer, isNearMiss } from "../game/nearMiss.js";

describe("isNearMiss", () => {
  it.each([
    ["distracted boyfreind", "distracted boyfriend", true],
    ["boyfriend", "distracted boyfriend", true],
    ["the", "the office", false],
    ["bad luck brian", "distracted boyfriend", false],
    ["", "distracted boyfriend", false],
    ["doge", "", false],
    ["", "", false],
    // Edit distance: 1 allowed up to 8 characters, 2 above.
    ["dogr", "doge", true],
    ["dgoe", "doge", true],
    ["drgr", "doge", false],
    ["abcdefgh", "abcdefgx", true],
    ["abcdefgh", "abcdefxx", false],
    ["abcdefghi", "abcdefgxx", true],
    ["abcdefghi", "abcdefxxx", false],
    // Only words of 3 or more characters outside the stop list count as the words left in.
    ["the", "the the", false],
    ["meme", "meme man", false],
    ["office", "the office", true],
    ["bad", "bad luck brian", true],
    ["of", "wall of fame", false],
    // One matching pair of crossed letters is no swap: each of these is two edits away.
    ["dgxe", "doge", false],
    ["xdge", "doge", false],
    ["", "7", false]
  ])("%j against %j is %s", (typed, canonical, expected) => {
    expect(isNearMiss(typed, canonical)).toBe(expected);
  });

  it.each([
    ["distracted boyfriend", "boyfriend"],
    ["doge alice example com", "doge"],
    ["doge 555 0100", "doge"],
    ["doge 91 23 45 67", "doge"],
    ["doge a l i c e", "doge"],
    ["of office", "the office"],
    ["the doge", "doge"]
  ])(
    "%j against %j is false: extra typed words could be a stranger's text, which is never stored",
    (typed, canonical) => {
      expect(isNearMiss(typed, canonical)).toBe(false);
    }
  );

  it("holds that any name with a letter or digit is a near miss of itself", () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z0-9]{1,12}$/), {
          minLength: 1,
          maxLength: 4
        }),
        (words) => {
          const name = words.join(" ");
          expect(isNearMiss(name, name)).toBe(true);
        }
      )
    );
  });
});

describe("isNearAnswer", () => {
  const question = { correctOption: "Distracted Boyfriend" };

  it.each([
    ["Distracted  boyfreind!", true],
    ["distracted boyfriend", false],
    ["bad luck brian", false]
  ])("answers %j with %s", (typed, expected) => {
    expect(isNearAnswer(typed, question)).toBe(expected);
  });
});

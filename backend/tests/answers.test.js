import { describe, expect, it } from "vitest";
import fixture from "../../test-fixtures/answer-normalization.json" with { type: "json" };
import { answersMatch, isCorrect, normalizeAnswer } from "../game/rules.js";

// A small seeded generator, so a failing property reruns with the same inputs.
function random(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Letters that change case and back unchanged, accented forms, a combining accent, digits and
// the separators players type.
const ALPHABET = [..."aAbBzZéÉüÜñÑжЖ19 \t!,-'́"];
function randomText(next) {
  const length = Math.floor(next() * 14);
  return Array.from(
    { length },
    () => ALPHABET[Math.floor(next() * ALPHABET.length)]
  ).join("");
}

describe("normalizeAnswer", () => {
  it.each(fixture.normalize)("turns $input into $expected", (row) => {
    expect(normalizeAnswer(row.input)).toBe(row.expected);
  });

  it("is idempotent, ignores case and leaves single-spaced words of letters and digits", () => {
    const next = random(7);
    for (let i = 0; i < 500; i++) {
      const text = randomText(next);
      const once = normalizeAnswer(text);
      expect(normalizeAnswer(once)).toBe(once);
      expect(normalizeAnswer(text.toUpperCase())).toBe(
        normalizeAnswer(text.toLowerCase())
      );
      expect(once).not.toMatch(/[^\p{L}\p{M}\p{N} ]/u);
      expect(once.split(" ").filter(Boolean).join(" ")).toBe(once);
    }
  });
});

describe("answersMatch", () => {
  it.each(fixture.match)(
    "$typed against $canonical is $matches",
    ({ typed, canonical, matches }) => {
      expect(answersMatch(typed, canonical)).toBe(matches);
    }
  );

  it("takes a number stored as the key as its text, but never a typed answer that is not text", () => {
    expect(answersMatch("1984", 1984)).toBe(true);
    expect(answersMatch("1985", 1984)).toBe(false);
    expect(answersMatch("x", Number.NaN)).toBe(false);
    expect(answersMatch(1984, "1984")).toBe(false);
    expect(answersMatch(undefined, "Paris")).toBe(false);
  });
});

describe("isCorrect", () => {
  it("compares a classic option by number only", () => {
    expect(isCorrect("classic", 2, { correctOption: 2 })).toBe(true);
    expect(isCorrect("classic", 3, { correctOption: 2 })).toBe(false);
    expect(isCorrect("classic", "2", { correctOption: 2 })).toBe(false);
    expect(isCorrect("classic", 0, { correctOption: 0 })).toBe(false);
  });

  it("compares a knowledge answer on its words, including one made of digits", () => {
    const paris = { correctOption: "Paris" };
    expect(isCorrect("knowledge", "paris!", paris)).toBe(true);
    expect(isCorrect("knowledge", "1984", { correctOption: "1984" })).toBe(
      true
    );
    expect(isCorrect("knowledge", "1984", { correctOption: 1984 })).toBe(true);
    expect(isCorrect("knowledge", "Lyon", paris)).toBe(false);
    expect(isCorrect("knowledge", 1984, { correctOption: "1984" })).toBe(false);
    expect(isCorrect("knowledge", "Paris", null)).toBe(false);
  });
});

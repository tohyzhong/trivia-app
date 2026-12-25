import { describe, expect, it } from "vitest";
import {
  applyLives,
  livesPlacing,
  matchState,
  suddenOutcome
} from "../game/lives.js";

const marks = (a, b, c) => ({ a, b, c });
const livesOf = (states) =>
  Object.fromEntries(Object.entries(states).map(([u, s]) => [u, s.lives]));
const outOf = (states) => Object.keys(states).filter((u) => states[u].out);

describe("lives after a regular round", () => {
  const start = { a: { lives: 2 }, b: { lives: 2 }, c: { lives: 2 } };

  it("follows a three-player match round by round", () => {
    // [marks, lives of a, b and c afterwards, who is out]
    const rounds = [
      [marks("correct", "wrong", "wrong"), [2, 1, 1], []],
      [marks("correct", "correct", "wrong"), [2, 1, 0], ["c"]],
      [marks("wrong", "wrong"), [2, 1, 0], ["c"]],
      [marks("wrong", "correct"), [1, 1, 0], ["c"]],
      [marks("correct", "wrong"), [1, 0, 0], ["b", "c"]]
    ];
    let states = start;
    for (const [round, [a, b, c], out] of rounds) {
      states = applyLives(states, round, 2);

      expect(livesOf(states)).toEqual({ a, b, c });
      expect(outOf(states)).toEqual(out);
    }
  });

  it("takes a life for no answer as for a wrong one", () => {
    const after = applyLives(start, marks("correct", "missing"), 2);

    expect(livesOf(after)).toEqual({ a: 2, b: 1, c: 1 });
  });

  it("starts a player who has none stored from the lobby's lives", () => {
    const after = applyLives({ a: {}, b: {} }, marks("correct", "wrong"), 3);

    expect(livesOf(after)).toEqual({ a: 3, b: 2 });
  });

  it("leaves the states it was given as they were", () => {
    applyLives(start, marks("correct", "wrong", "wrong"), 2);

    expect(livesOf(start)).toEqual({ a: 2, b: 2, c: 2 });
  });
});

describe("a sudden-death question", () => {
  it.each([
    [{ a: "correct", b: "wrong" }, ["b"]],
    [{ a: "correct", b: "missing" }, ["b"]],
    [{ a: "correct", b: "correct" }, []],
    [{ a: "wrong", b: "missing" }, []]
  ])("with the marks %o puts out %o", (round, out) => {
    expect(suddenOutcome(round)).toEqual(out);
  });
});

describe("where a match stands after a round", () => {
  const out = { out: true };
  const inPlay = {};
  const match = (round, states) => ({
    gameSettings: { numQuestions: 3 },
    gameState: { round, playerStates: states }
  });

  it.each([
    ["regular questions remain and two are in", 1, [inPlay, inPlay], "play"],
    ["one player is left", 1, [inPlay, out], "end"],
    ["nobody is left", 2, [out, out], "end"],
    ["the last regular question leaves two in", 3, [inPlay, inPlay], "sudden"],
    ["the last regular question leaves one in", 3, [inPlay, out], "end"],
    ["four sudden-death questions are behind", 7, [inPlay, inPlay], "sudden"],
    ["the fifth sudden-death question is behind", 8, [inPlay, inPlay], "end"]
  ])("when %s it is %s", (_, round, [a, b], state) => {
    expect(matchState(match(round, { a, b }))).toBe(state);
  });
});

describe("the placing of a Lives match", () => {
  const places = (outRounds, scores) =>
    Object.fromEntries(
      Object.entries(livesPlacing(outRounds, scores)).map(([name, p]) => [
        name,
        p.rank
      ])
    );

  it("puts the last one standing first, then the later out the better", () => {
    const placing = livesPlacing(
      { c: 2, a: undefined, b: 5 },
      { a: 100, b: 900, c: 500 }
    );

    expect(placing).toEqual({
      a: { rank: 1, won: true },
      b: { rank: 2, won: false },
      c: { rank: 3, won: false }
    });
  });

  it("orders those out on the same question by points, equal ones shared", () => {
    expect(
      places({ a: undefined, b: 2, c: 2, d: 2 }, { a: 0, b: 5, c: 9, d: 5 })
    ).toEqual({ a: 1, c: 2, b: 3, d: 3 });
  });

  it("places a leaver below a player put out when the open question closes and above one put out earlier, whatever the points", () => {
    // The leaver left while question 3 was open (2.5); b went out on 2, d on 3.
    expect(
      places(
        { a: undefined, leaver: 2.5, b: 2, d: 3 },
        { a: 100, leaver: 0, b: 900, d: 50 }
      )
    ).toEqual({ a: 1, d: 2, leaver: 3, b: 4 });
  });

  it("shares first place between those still in, whatever their points", () => {
    expect(
      livesPlacing(
        { a: undefined, b: undefined, c: 1 },
        { a: 900, b: 100, c: 0 }
      )
    ).toEqual({
      a: { rank: 1, won: true },
      b: { rank: 1, won: true },
      c: { rank: 3, won: false }
    });
  });

  it("gives no win when nobody is left standing", () => {
    expect(livesPlacing({ a: 2, b: 3 }, { a: 0, b: 0 })).toEqual({
      a: { rank: 2, won: false },
      b: { rank: 1, won: false }
    });
  });
});

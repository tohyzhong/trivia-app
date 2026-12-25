import { describe, expect, it } from "vitest";
import { pickQuestion, puzzleNumber, shareText } from "../game/daily.js";

const TODAY = "2027-04-21";
const picked = (candidates, lastUsed) =>
  pickQuestion(candidates, new Map(Object.entries(lastUsed)), TODAY)?._id;
// Each question has an answer of its own, spelled as its id.
const bank = (...ids) => ids.map((_id) => ({ _id, correctOption: _id }));

describe("pickQuestion", () => {
  // 100 days before TODAY is 2027-01-11, 200 days before is 2026-10-03.
  const lastUsed = { recent: "2027-01-11", old: "2026-10-03" };

  it.each([
    [["recent", "old", "new"], "old"],
    [["recent", "new", "old"], "new"]
  ])(
    "takes the first of %j that 180 days have not used: %s",
    (ids, expected) => {
      expect(picked(bank(...ids), lastUsed)).toBe(expected);
    }
  );

  // 180 days before TODAY is 2026-10-23, 181 days before is 2026-10-22.
  it("is fresh again exactly 180 days after its last use", () => {
    const used = { edge: "2026-10-23", older: "2026-10-22" };

    expect(picked(bank("edge", "older"), used)).toBe("edge");
  });

  it("counts an answer as used whatever question had it, however it is written", () => {
    const twins = [
      { _id: "twin", correctOption: "Giga Chad" },
      { _id: "other", correctOption: "Doge" }
    ];

    expect(picked(twins, { gigachad: "2027-04-20" })).toBe("other");
  });

  it("takes the one whose answer was used longest ago when all were used recently", () => {
    const used = { b: "2027-03-01", c: "2027-01-11", d: "2027-04-20" };

    expect(picked(bank("b", "c", "d"), used)).toBe("c");
  });

  it("has nothing to take from an empty pool", () => {
    expect(pickQuestion([], new Map(), TODAY)).toBeNull();
  });
});

describe("the puzzle number", () => {
  // From 2026-12-20: 11 days of December, 31, 28, 31 and 21 of April make 122 days.
  it.each([
    ["2026-12-20", 1],
    ["2027-04-21", 123]
  ])("numbers %s as #%i from the first day", (date, number) => {
    expect(puzzleNumber(date, "2026-12-20")).toBe(number);
  });
});

describe("the share text", () => {
  const wrong = { text: "a" };

  it("shows the guess that won as green after the wrong ones as red", () => {
    const attempt = { status: "won", guesses: [wrong, wrong, wrong] };

    expect(shareText(123, attempt)).toBe("Rizz Daily #123 3/6\n🟥🟥🟩");
  });

  it("shows a lost puzzle as X with six red squares", () => {
    const attempt = { status: "lost", guesses: Array(6).fill(wrong) };

    expect(shareText(123, attempt)).toBe("Rizz Daily #123 X/6\n🟥🟥🟥🟥🟥🟥");
  });
});

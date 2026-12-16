import { describe, expect, it } from "vitest";
import fixture from "../../test-fixtures/text-safety.json" with { type: "json" };
import { hasProfanity, isBlocked } from "../utils/textSafety.js";

// A row is named by its position: its input may be a slur or an invisible character.
const rows = (list) =>
  list.map(({ input, expected }, i) => [i, input, expected]);

describe("text safety rules shared with the client", () => {
  it.each(rows(fixture.mask))(
    "mask row %i: profanity verdict follows the expected mask",
    (_, input, expected) => {
      expect(hasProfanity(input)).toBe(input !== expected);
    }
  );

  it.each(rows(fixture.blocked))(
    "blocked row %i: verdict is as expected",
    (_, input, expected) => {
      expect(isBlocked(input)).toBe(expected);
    }
  );
});

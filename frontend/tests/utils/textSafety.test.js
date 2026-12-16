import { describe, expect, it } from "vitest";
import fixture from "../../../test-fixtures/text-safety.json";
import { hasProfanity, maskText } from "../../src/utils/textSafety.ts";

describe("text safety rules shared with the server", () => {
  // A row is named by its position: its input may be an invisible character.
  it.each(fixture.mask.map(({ input, expected }, i) => [i, input, expected]))(
    "mask row %i is masked as expected",
    (_, input, expected) => {
      expect(maskText(input)).toBe(expected);
      expect(hasProfanity(input)).toBe(input !== expected);
    }
  );
});

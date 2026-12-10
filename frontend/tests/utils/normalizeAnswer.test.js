import { describe, expect, it } from "vitest";
import fixture from "../../../test-fixtures/answer-normalization.json";
import { normalizeAnswer } from "../../src/utils/normalizeAnswer.ts";

describe("normalizeAnswer", () => {
  it.each(fixture.normalize.map(({ input, expected }) => [input, expected]))(
    "turns %j into %j, as the server does",
    (input, expected) => {
      expect(normalizeAnswer(input)).toBe(expected);
    }
  );
});

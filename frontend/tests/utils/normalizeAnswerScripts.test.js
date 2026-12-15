import { describe, expect, it } from "vitest";
import { normalizeAnswer } from "../../src/utils/normalizeAnswer.ts";

describe("normalizeAnswer marks next to other scripts", () => {
  it("keeps the mark of a Cyrillic letter that follows Latin text", () => {
    // Only the letter and its mark matter, not the form the text is written in.
    expect(normalizeAnswer("ab \u0451").normalize("NFC")).toBe("ab \u0451");
  });

  it("drops every accent stacked on a Latin letter", () => {
    expect(normalizeAnswer("e\u0301\u0327")).toBe("e");
  });
});

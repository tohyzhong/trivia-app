import { describe, expect, it } from "vitest";
import { hasProfanity } from "../utils/textSafety.js";

describe("letters typed one by one", () => {
  it("are not joined across a longer word between them", () => {
    expect(hasProfanity("s h and i t")).toBe(false);
  });

  it.each(["t a r d", "and t a r d"])(
    "add no letters of their own to %s",
    (text) => {
      expect(hasProfanity(text)).toBe(false);
    }
  );
});

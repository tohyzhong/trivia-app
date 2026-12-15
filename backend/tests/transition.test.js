import { describe, expect, it } from "vitest";
import { isDuplicateKey } from "../game/transition.js";

describe("isDuplicateKey", () => {
  it("is true for the unique-index error code only", () => {
    expect(isDuplicateKey({ code: 11000 })).toBe(true);
    expect(isDuplicateKey({ code: 121 })).toBe(false);
    expect(isDuplicateKey(new Error("boom"))).toBe(false);
  });

  it("is false when nothing was thrown", () => {
    expect(isDuplicateKey(undefined)).toBe(false);
  });
});

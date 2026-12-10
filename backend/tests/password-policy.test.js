import { describe, expect, it } from "vitest";
import { validatePassword } from "../utils/passwordPolicy.js";

describe("validatePassword for a value that is not text", () => {
  it.each([undefined, 12345678901234])(
    "answers the length rule for %s",
    (value) => {
      expect(validatePassword(value)).toMatch(/at least 12 characters/);
    }
  );
});

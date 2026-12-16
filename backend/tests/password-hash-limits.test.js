import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { matchesPassword } from "../utils/passwordHash.js";

// bcrypt reads only the first 72 bytes, so a longer text matches the hash of its own start and only
// the length limit can refuse it.
const hashOf = (text) => bcrypt.hash(text, 4);

describe("the passwords the sign-in check accepts", () => {
  it.each([
    ["128 characters, the longest accepted", 128, true],
    ["129 characters", 129, false]
  ])("answers for %s", async (_case, length, accepted) => {
    const plain = "a".repeat(length);

    expect(await matchesPassword(plain, await hashOf(plain))).toBe(accepted);
  });

  it("never accepts an empty password, even against a hash of one", async () => {
    expect(await matchesPassword("", await hashOf(""))).toBe(false);
  });
});

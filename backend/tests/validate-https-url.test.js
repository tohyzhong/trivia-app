import { describe, expect, it } from "vitest";
import { isHttpsUrl } from "../utils/validate.js";

describe("isHttpsUrl", () => {
  it.each([
    ["an https address", "https://cdn.example.test/meme.jpg", true],
    ["a plain http address", "http://cdn.example.test/meme.jpg", false],
    [
      "an https address with a login",
      "https://user:pw@cdn.example.test/a",
      false
    ],
    [
      "an https address with only a username",
      "https://user@cdn.example.test/a",
      false
    ],
    [
      "an https address with only a password",
      "https://:pw@cdn.example.test/a",
      false
    ],
    ["a script address", "javascript:alert(1)", false],
    ["a bare file name", "meme.jpg", false],
    ["an empty string", "", false]
  ])("answers exactly %s as %s", (_, value, expected) => {
    expect(isHttpsUrl(value)).toBe(expected);
  });
});

import { describe, expect, it } from "vitest";
import { safeReturnPath } from "../../src/utils/returnPath";

describe("a return address that cannot be followed", () => {
  // The answer is handed to the router, so it has to be a real path: the home page's.
  it.each([
    ["one the browser cannot parse", "//["],
    ["another site's", "//evil.example/phish"],
    ["another site's behind a backslash", "/\\evil.example/phish"],
    ["another site's in full", "https://evil.example/phish"],
    ["missing", null]
  ])("is replaced by the home page when it is %s", (_, next) => {
    expect(safeReturnPath(next)).toBe("/");
  });
});

describe("a return address on this site", () => {
  it("comes back with its query and fragment", () => {
    expect(safeReturnPath("/play/join/abc?x=1#h")).toBe("/play/join/abc?x=1#h");
  });
});

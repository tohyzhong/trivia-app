import { describe, expect, it } from "vitest";
import { canManage } from "../../src/components/profilepage/canManage";

describe("canManage", () => {
  it.each([
    ["superadmin", "superadmin", true],
    ["superadmin", "admin", true],
    ["superadmin", "user", true],
    ["admin", "superadmin", false],
    ["admin", "admin", false],
    ["admin", "user", true],
    // An account sent without a role is a plain user's.
    ["admin", undefined, true],
    ["user", "superadmin", false],
    ["user", "admin", false],
    ["user", "user", false],
    [undefined, "user", false]
  ])("a %s viewer over a %s account: %s", (viewer, target, expected) => {
    expect(canManage(viewer, target)).toBe(expected);
  });
});

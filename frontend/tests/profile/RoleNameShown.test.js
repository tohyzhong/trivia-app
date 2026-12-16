import { describe, expect, it } from "vitest";
import { roleLabel } from "../../src/components/profilepage/roleLabel";

describe("the role shown for an account", () => {
  it.each([
    ["superadmin", "Superadmin"],
    ["admin", "Admin"],
    ["user", "User"]
  ])("a %s is shown as %s", (role, name) => {
    expect(roleLabel(role)).toMatch(new RegExp(` ${name}$`));
  });
});

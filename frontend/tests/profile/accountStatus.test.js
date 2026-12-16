import { describe, expect, it } from "vitest";
import { statusOf } from "../../src/components/profilepage/accountStatus";

describe("the status shown for an account", () => {
  it.each([
    [{ gameBan: true, verified: false }, "Banned"],
    // A game ban hides the verification.
    [{ gameBan: true, verified: true }, "Banned"],
    [{ gameBan: false, verified: true }, "Verified"],
    [{ gameBan: false, verified: false }, "Not Verified"]
  ])("reads %j as %s", (account, label) => {
    expect(statusOf(account).label).toBe(label);
  });
});

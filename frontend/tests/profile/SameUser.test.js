import { describe, expect, it } from "vitest";
import { sameUser } from "../../src/components/profilepage/sameUser";

describe("telling whether two usernames are the same player", () => {
  it.each([
    ["Alice", "aLICE", true],
    ["alice", "bob", false],
    ["", "", false],
    [undefined, "alice", false]
  ])("%j and %j: %s", (one, other, same) => {
    expect(sameUser(one, other)).toBe(same);
  });
});

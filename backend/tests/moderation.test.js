import { describe, expect, it } from "vitest";
import { moderate } from "./helpers/accountRequests.js";
import { createUser } from "./helpers/users.js";

describe("a ban the account already has, or a lift of one it does not have", () => {
  it.each([
    ["ban", { gameBan: true }, false, "banned"],
    ["ban", {}, true, "unbanned"],
    ["chatban", { chatBan: true }, false, "chat banned"],
    ["chatban", {}, true, "chat unbanned"]
  ])(
    "is refused by /%s in words that name the state (%o, unban %s)",
    async (route, flags, unban, state) => {
      await createUser({ username: "target", ...flags });

      const res = await moderate(route, "target", unban);

      expect(res.status).toBe(400);
      expect(res.body.message).toBe(`User not found or user already ${state}.`);
    }
  );
});

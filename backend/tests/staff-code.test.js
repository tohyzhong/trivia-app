import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./helpers/testApp.js";
import { createUser, sendWithStaffCode, staffCode } from "./helpers/users.js";

const chatBan = async (admin, mfaCode) => {
  const target = await createUser();
  return request.post("/api/profile/chatban").set("Cookie", admin.cookie).send({
    bannedUser: target.username,
    reason: "test",
    unban: false,
    mfaCode
  });
};
// Straight to the route, without the retry: a refusal by the server must show.
const banWithNextCode = async (admin) =>
  chatBan(admin, await staffCode({ id: admin.id }));

// The helper behind every staff moderation call in the suite: a 30 s window holds three codes.
describe("staffCode", () => {
  // A running clock can pass a 30 s step mid-test, which opens the window to one more code.
  // Frozen 1 s before a step ends, the worst moment of a running one.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(59_000);
  });
  afterEach(() => vi.useRealTimers());

  it("gives three accepted codes in a row for one account", async () => {
    const admin = await createUser({ role: "admin" });

    for (let call = 1; call <= 3; call++)
      expect((await banWithNextCode(admin)).status).toBe(200);
  });

  it("refuses a fourth code instead of handing out one the server would reject", async () => {
    const admin = await createUser({ role: "admin" });
    for (let call = 1; call <= 3; call++) await banWithNextCode(admin);

    await expect(staffCode({ id: admin.id })).rejects.toThrow(/three codes/);
  });

  it.each([
    ["first", 0],
    ["second", 1]
  ])(
    "gets the %s code of a window accepted when a step ends before the request",
    async (_, earlier) => {
      const admin = await createUser({ role: "admin" });
      for (let call = 0; call < earlier; call++) await banWithNextCode(admin);

      const res = await sendWithStaffCode({ id: admin.id }, (code) => {
        vi.setSystemTime(60_000);
        return chatBan(admin, code);
      });

      expect(res.status).toBe(200);
    }
  );

  it.each([
    ["That code is not valid.", 2],
    ["That code was already used. Wait for the next one.", 1]
  ])("sends a request answered %j %i time(s)", async (message, times) => {
    const admin = await createUser({ role: "admin" });
    const send = vi.fn(async () => ({ status: 400, body: { message } }));

    const res = await sendWithStaffCode({ id: admin.id }, send);

    expect(res.status).toBe(400);
    expect(send).toHaveBeenCalledTimes(times);
  });
});

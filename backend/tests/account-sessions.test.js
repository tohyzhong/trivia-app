import { describe, expect, it } from "vitest";
import {
  applyLink,
  moderate,
  ownPassword,
  settings,
  whoAmI
} from "./helpers/accountRequests.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

const WRONG_PASSWORD = "Current password is incorrect.";
const NEW_ADDRESS = "moved@example.test";

describe.each([
  ["change-password", {}],
  ["change-email", { newEmail: NEW_ADDRESS }],
  ["delete-account", {}]
])("%s needs the current password", (route, extra) => {
  it.each([
    ["missing", {}],
    ["wrong", { currentPassword: "WrongPassword!123" }],
    ["empty", { currentPassword: "" }],
    ["an object", { currentPassword: { $ne: "" } }]
  ])(
    "refuses a %s one with a single message and sends no mail",
    async (_, body) => {
      const user = await createUser();

      const res = await settings(route, user, { ...extra, ...body });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe(WRONG_PASSWORD);
      expect(mail.sent).toHaveLength(0);
    }
  );

  it("sends the link when the current password is right", async () => {
    const user = await createUser();

    const res = await settings(route, user, { ...extra, ...ownPassword });

    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(1);
  });

  it("counts a wrong guess against the account's mail limit", async () => {
    const user = await createUser();
    const guess = () =>
      settings(route, user, { ...extra, currentPassword: "WrongPassword!123" });

    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await guess()).status);

    expect(statuses).toEqual([400, 400, 400, 429]);
  });
});

describe("an email change", () => {
  it("mails the old address only once the change is applied", async () => {
    const user = await createUser();
    const sent = await settings("change-email", user, {
      ...ownPassword,
      newEmail: NEW_ADDRESS
    });
    expect(sent.status).toBe(200);
    expect(mail.to(user.email)).toHaveLength(0);

    const applied = await request.post("/api/settings/verify-action").send({
      token: tokenFromMail(mail.to(NEW_ADDRESS)[0]),
      action: "change-email"
    });

    expect(applied.status).toBe(200);
    expect(mail.to(user.email)).toHaveLength(1);
    expect(mail.to(user.email)[0].subject).toMatch(/email change/i);
  });

  it("sends no notice when the change is refused", async () => {
    const user = await createUser();
    await createUser({ email: NEW_ADDRESS });
    const applied = await applyLink(
      user,
      "change-email",
      { newEmail: NEW_ADDRESS },
      "change-email"
    );

    expect(applied.status).toBe(400);
    expect(mail.to(user.email)).toHaveLength(0);
  });

  it("signs the account out everywhere", async () => {
    const user = await createUser();
    const cookie = await loginAs(request, user);
    const applied = await applyLink(
      user,
      "change-email",
      { newEmail: NEW_ADDRESS },
      "change-email"
    );
    expect(applied.status).toBe(200);

    expect((await whoAmI(cookie)).status).toBe(401);
    expect((await whoAmI(user.cookie)).status).toBe(401);
    const relogin = await loginAs(request, user);
    expect((await whoAmI(relogin)).body.email).toBe(NEW_ADDRESS);
  });
});

describe("a ban ends the account's other sessions", () => {
  it.each(["ban", "chatban"])("%s signs the target out", async (route) => {
    const target = await createUser();
    const cookie = await loginAs(request, target);

    expect((await moderate(route, target.username)).status).toBe(200);

    expect((await whoAmI(cookie)).status).toBe(401);
  });

  it.each(["ban", "chatban"])(
    "lifting a %s keeps the sessions open",
    async (route) => {
      const target = await createUser();
      await moderate(route, target.username);
      const cookie = await loginAs(request, target);

      expect((await moderate(route, target.username, true)).status).toBe(200);

      expect((await whoAmI(cookie)).body.guest).toBe(false);
    }
  );

  it("does not sign anyone out when the ban was refused", async () => {
    const target = await createUser({ gameBan: true });
    const cookie = await loginAs(request, target);

    expect((await moderate("ban", target.username)).status).toBe(400);

    expect((await whoAmI(cookie)).body.guest).toBe(false);
  });
});

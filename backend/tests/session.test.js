import { describe, expect, it } from "vitest";
import User from "../models/User.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  DEFAULT_PASSWORD,
  createUser,
  fixtures,
  loginAs
} from "./helpers/users.js";

const whoAmI = (cookie) => request.get("/api/auth/me").set("Cookie", cookie);

const ban = (cookie, bannedUser) =>
  staffRequest("post", "/api/profile/ban", cookie, {
    bannedUser,
    reason: "test",
    unban: false
  });

const isGameBanned = async (username) =>
  (await User.findOne({ username })).gameBan;

const mailedToken = (address) => tokenFromMail(mail.to(address).at(-1));

async function loggedIn(options) {
  const account = await createUser(options);
  return { ...account, cookie: await loginAs(request, account) };
}

describe("a session ends with the password or the account", () => {
  it("refuses a cookie issued before the password was changed", async () => {
    const user = await loggedIn();
    await request
      .post("/api/settings/change-password")
      .set("Cookie", user.cookie)
      .send({ username: user.username, currentPassword: DEFAULT_PASSWORD });
    const change = await request.post("/api/settings/verify-action").send({
      token: mailedToken(user.email),
      action: "change-password",
      newPassword: "Newpass12345"
    });
    expect(change.status).toBe(200);

    expect((await whoAmI(user.cookie)).status).toBe(401);
    const fresh = await loginAs(request, {
      username: user.username,
      password: "Newpass12345"
    });
    expect((await whoAmI(fresh)).body.guest).toBe(false);
  });

  it("refuses a cookie issued before the password was reset by email", async () => {
    const user = await loggedIn();
    await request.post("/api/auth/forgotpassword").send({ email: user.email });
    const reset = await request
      .post("/api/auth/resetpassword")
      .send({ token: mailedToken(user.email), password: "Newpass12345" });
    expect(reset.status).toBe(200);

    expect((await whoAmI(user.cookie)).status).toBe(401);
  });

  it("does not let the cookie of a deleted account act on a re-registered username", async () => {
    const original = await loggedIn({ username: "reused1" });
    await request
      .post("/api/settings/delete-account")
      .set("Cookie", original.cookie)
      .send({
        username: original.username,
        currentPassword: DEFAULT_PASSWORD
      });
    const deleted = await request
      .post("/api/settings/verify-action")
      .send({ token: mailedToken(original.email), action: "delete-account" });
    expect(deleted.status).toBe(200);
    const signup = await request.post("/api/auth/register").send({
      email: "victim@example.test",
      username: "reused1",
      password: DEFAULT_PASSWORD
    });
    expect(signup.status).toBe(201);
    mail.reset();

    const takeover = await request
      .post("/api/settings/change-email")
      .set("Cookie", original.cookie)
      .send({ username: "reused1", newEmail: "attacker@example.test" });

    expect(takeover.status).toBe(401);
    expect(mail.sent).toHaveLength(0);
    expect((await whoAmI(original.cookie)).status).toBe(401);
  });
});

describe("role and email come from the database, not the cookie", () => {
  it("reads the role from the database, so a demoted admin is refused at once", async () => {
    const admin = await loggedIn({ role: "admin" });
    const target = await createUser();
    expect((await ban(admin.cookie, target.username)).status).toBe(200);
    await User.updateOne({ _id: admin.id }, { role: "user" });
    await User.updateOne({ username: target.username }, { gameBan: false });

    const res = await ban(admin.cookie, target.username);

    expect(res.status).toBe(403);
    expect(await isGameBanned(target.username)).toBe(false);
  });

  it("signs a demoted admin out when the superadmin changes the role", async () => {
    const admin = await loggedIn({ role: "admin" });
    const target = await createUser();
    const demote = await staffRequest(
      "put",
      `/api/profile/updaterole/${admin.username}`,
      fixtures.superadmin.cookie,
      { role: "user" }
    );
    expect(demote.status).toBe(200);

    const stale = await ban(admin.cookie, target.username);
    const relogin = await ban(await loginAs(request, admin), target.username);

    expect(stale.status).toBe(401);
    expect(relogin.status).toBe(403);
    expect(await isGameBanned(target.username)).toBe(false);
  });

  it("keeps the role after the player changes their email and signs in again", async () => {
    const player = await loggedIn();
    const target = await createUser();
    const newEmail = "changed@example.test";
    await request
      .post("/api/settings/change-email")
      .set("Cookie", player.cookie)
      .send({
        username: player.username,
        newEmail,
        currentPassword: DEFAULT_PASSWORD
      });
    const verify = await request
      .post("/api/settings/verify-action")
      .set("Cookie", player.cookie)
      .send({ token: mailedToken(newEmail), action: "change-email" });
    expect(verify.status).toBe(200);
    expect((await whoAmI(player.cookie)).status).toBe(401);
    const cookie = await loginAs(request, player);

    const res = await ban(cookie, target.username);

    expect(res.status).toBe(403);
    expect(await isGameBanned(target.username)).toBe(false);
    expect((await whoAmI(cookie)).body.email).toBe(newEmail);
  });
});

describe("accounts stored before the session fields existed", () => {
  it("accepts a legacy account that has no token version yet", async () => {
    const legacy = await createUser();
    await User.collection.updateOne(
      { _id: legacy.user._id },
      { $unset: { tokenVersion: "" } }
    );
    const cookie = await loginAs(request, legacy);

    expect((await whoAmI(cookie)).body.guest).toBe(false);
  });

  it("signs a legacy account out when its password changes", async () => {
    const legacy = await createUser();
    await User.collection.updateOne(
      { _id: legacy.user._id },
      { $unset: { tokenVersion: "" } }
    );
    const cookie = await loginAs(request, legacy);
    await request
      .post("/api/auth/forgotpassword")
      .send({ email: legacy.email });
    await request
      .post("/api/auth/resetpassword")
      .send({ token: mailedToken(legacy.email), password: "Newpass12345" });

    expect((await whoAmI(cookie)).status).toBe(401);
  });

  it("treats an account stored without a role as a plain user", async () => {
    const legacy = await createUser();
    const target = await createUser();
    await User.collection.updateOne(
      { _id: legacy.user._id },
      { $unset: { role: "" } }
    );
    const cookie = await loginAs(request, legacy);

    const res = await ban(cookie, target.username);

    expect(res.status).toBe(403);
    expect(await isGameBanned(target.username)).toBe(false);
  });
});

describe("a signed link is not a session", () => {
  it.each([
    [
      "password reset",
      async (user) => {
        await request
          .post("/api/auth/forgotpassword")
          .send({ email: user.email });
        return mailedToken(user.email);
      }
    ],
    [
      "email verification",
      async (user) => {
        await User.updateOne({ _id: user.id }, { verified: false });
        await request
          .post("/api/auth/send-verification-email")
          .send({ username: user.username });
        return mailedToken(user.email);
      }
    ]
  ])("refuses a %s token sent as the session cookie", async (_, mailLink) => {
    const attacker = await createUser();
    const token = await mailLink(attacker);

    expect((await whoAmI(`token=${token}`)).status).toBe(401);
    const res = await ban(`token=${token}`, fixtures.superadmin.username);
    expect(res.status).toBe(401);
    expect(await isGameBanned(fixtures.superadmin.username)).toBe(false);
  });
});

describe("a chat ban follows the account, not the cookie", () => {
  it("applies and lifts at once without the player signing in again", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    const chat = () =>
      request
        .post(`/api/lobby/chat/${lobby.lobbyId}`)
        .set("Cookie", player.cookie)
        .send({ message: "hello" });
    expect((await chat()).status).toBe(200);

    await User.updateOne({ username: player.username }, { chatBan: true });
    const banned = await chat();
    await User.updateOne({ username: player.username }, { chatBan: false });
    const lifted = await chat();

    expect(banned.status).toBe(403);
    expect(banned.body.message).toBe("User is chat banned.");
    expect(lifted.status).toBe(200);
  });
});

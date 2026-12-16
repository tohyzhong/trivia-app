import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mail, socketFake, tokenFromMail } from "./helpers/fakes.js";
import {
  connectClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { request } from "./helpers/testApp.js";
import { staffRequest } from "./helpers/moderation.js";
import { createUser, fixtures, loginAs } from "./helpers/users.js";

describe("sockets of a user the server removes", () => {
  let server;
  let target;
  const clients = [];

  // Two tabs of the target account and one of an unrelated account, all on the real socket server.
  beforeEach(async () => {
    server = await startSocketServer();
    socketFake.live = server.io;
    target = await createUser();
  });

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server.close();
  });

  const open = async (cookie) => {
    const client = await connectClient(server.url, cookie);
    clients.push(client);
    return client;
  };

  it("closes every tab of a user who is game banned, and no other socket", async () => {
    const tabs = [await open(target.cookie), await open(target.cookie)];
    const bystander = await open(fixtures.basic.cookie);
    const closed = tabs.map((tab) => waitFor(tab, "disconnect", 10000));

    const res = await staffRequest(
      "post",
      "/api/profile/ban",
      fixtures.admin.cookie,
      { bannedUser: target.username, reason: "Cheating", unban: false }
    );

    expect(res.status).toBe(200);
    await Promise.all(closed);
    expect(tabs.map((tab) => tab.connected)).toEqual([false, false]);
    expect(bystander.connected).toBe(true);
  });

  it("closes every tab of a user who is chat banned", async () => {
    const tabs = [await open(target.cookie), await open(target.cookie)];
    const closed = tabs.map((tab) => waitFor(tab, "disconnect", 10000));

    const res = await staffRequest(
      "post",
      "/api/profile/chatban",
      fixtures.admin.cookie,
      { bannedUser: target.username, reason: "Spam", unban: false }
    );

    expect(res.status).toBe(200);
    await Promise.all(closed);
    expect(tabs.map((tab) => tab.connected)).toEqual([false, false]);
  });

  it("closes every tab of a user whose email address changed", async () => {
    const tabs = [await open(target.cookie), await open(target.cookie)];
    const closed = tabs.map((tab) => waitFor(tab, "disconnect", 10000));
    const newEmail = "moved@example.test";
    await request
      .post("/api/settings/change-email")
      .set("Cookie", target.cookie)
      .send({
        username: target.username,
        newEmail,
        currentPassword: target.password
      });

    const res = await request.post("/api/settings/verify-action").send({
      token: tokenFromMail(mail.to(newEmail).at(-1)),
      action: "change-email"
    });

    expect(res.status).toBe(200);
    await Promise.all(closed);
    expect(tabs.map((tab) => tab.connected)).toEqual([false, false]);
  });

  it("keeps the sockets of a user who is unbanned", async () => {
    await staffRequest("post", "/api/profile/ban", fixtures.admin.cookie, {
      bannedUser: target.username,
      reason: "Cheating",
      unban: false
    });
    const tab = await open(await loginAs(request, target));

    const res = await staffRequest(
      "post",
      "/api/profile/ban",
      fixtures.admin.cookie,
      { bannedUser: target.username, reason: "Appeal", unban: true }
    );

    expect(res.status).toBe(200);
    // A round trip after the ban route answered: a close would have arrived by now.
    await new Promise((resolve) => tab.emit("time", resolve));
    expect(tab.connected).toBe(true);
  });

  it("closes every tab of a user whose account is deleted", async () => {
    const tabs = [await open(target.cookie), await open(target.cookie)];
    const closed = tabs.map((tab) => waitFor(tab, "disconnect"));
    await request
      .post("/api/settings/delete-account")
      .set("Cookie", target.cookie)
      .send({ username: target.username, currentPassword: target.password });
    const token = tokenFromMail(mail.to(target.email).at(-1));

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "delete-account" });

    expect(res.status).toBe(200);
    await Promise.all(closed);
    expect(tabs.map((tab) => tab.connected)).toEqual([false, false]);
  });
});

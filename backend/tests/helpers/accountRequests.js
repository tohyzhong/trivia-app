import { expect } from "vitest";
import { mail, tokenFromMail } from "./fakes.js";
import { staffRequest } from "./moderation.js";
import { request } from "./testApp.js";
import { DEFAULT_PASSWORD, fixtures } from "./users.js";

export const whoAmI = (cookie) =>
  request.get("/api/auth/verify-token").set("Cookie", cookie);

/** A signed-in account's request to one of the /api/settings routes. */
export const settings = (route, user, body) =>
  request
    .post(`/api/settings/${route}`)
    .set("Cookie", user.cookie)
    .send({ username: user.username, ...body });

export const ownPassword = { currentPassword: DEFAULT_PASSWORD };

/** An admin's ban, chat ban or lifting of one (`route` is "ban" or "chatban"). */
export const moderate = (route, bannedUser, unban = false) =>
  staffRequest("post", `/api/profile/${route}`, fixtures.admin.cookie, {
    bannedUser,
    reason: "test",
    unban
  });

/** Asks for a settings link with the account's own password, then confirms it with the mailed token. */
export async function applyLink(user, route, body, action) {
  const sent = await settings(route, user, { ...ownPassword, ...body });
  expect(sent.status).toBe(200);
  const to = body?.newEmail ?? user.email;
  return request
    .post("/api/settings/verify-action")
    .send({ token: tokenFromMail(mail.to(to).at(-1)), action });
}

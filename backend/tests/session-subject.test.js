import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";
import {
  ISSUER,
  encryptCookieValue,
  sessionCookieName,
  signingSecret
} from "../utils/session.js";

const secondsNow = () => Math.floor(Date.now() / 1000);

// Signed with the server's key, so only the shape of `sub` can refuse them. It reaches a database
// lookup or a field path, where an odd one failed with a server error.
describe("a signed token with an oddly shaped subject", () => {
  const cookieOf = (claims) =>
    `${sessionCookieName()}=${encryptCookieValue(
      jwt.sign(claims, signingSecret(), {
        algorithm: "HS256",
        expiresIn: "1h",
        issuer: ISSUER,
        audience: "rizzquiz-session"
      })
    )}`;
  const statuses = async (cookie) => [
    (await request.get("/api/auth/me").set("Cookie", cookie)).status,
    (await request.get("/api/lobby/check").set("Cookie", cookie)).status
  ];

  it.each([[""], ["toString"], [5], [{}]])(
    "is refused for an account: %j",
    async (sub) => {
      const cookie = cookieOf({
        typ: "session",
        sub,
        tv: 0,
        authAt: secondsNow()
      });

      expect(await statuses(cookie)).toEqual([401, 401]);
    }
  );

  it.each([[""], ["$ne"], [".*"], [{}], [{ toString: 1 }], ["Guest-abcd"]])(
    "is refused for a guest: %j",
    async (sub) => {
      expect(await statuses(cookieOf({ typ: "guest", sub }))).toEqual([
        401, 401
      ]);
    }
  );

  it("is not refused for a guest name the server could have issued", async () => {
    const cookie = cookieOf({ typ: "guest", sub: "Guest-ABCD2345" });

    expect(await statuses(cookie)).toEqual([200, 200]);
  });
});

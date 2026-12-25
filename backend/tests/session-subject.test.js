import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";
import {
  ISSUER,
  encryptCookieValue,
  mfaCookieName,
  sessionCookieName,
  signingSecret
} from "../utils/session.js";
import { signLink } from "../utils/links.js";
import { resolveGuest, signSession } from "../utils/session.js";
import { createUser, guestSession } from "./helpers/users.js";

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

// The other two tokens that name an account: the second sign-in step and a mailed link.
describe("another signed token with an oddly shaped subject", () => {
  it.each([["toString"], [{}]])(
    "is refused on the second sign-in step: %j",
    async (sub) => {
      const token = jwt.sign(
        { typ: "mfa-pending", sub, jti: "step", tv: 0 },
        signingSecret(),
        {
          algorithm: "HS256",
          expiresIn: "5m",
          issuer: ISSUER,
          audience: "rizzquiz-mfa"
        }
      );

      const res = await request
        .post("/api/mfa/verify")
        .set("Cookie", `${mfaCookieName()}=${encryptCookieValue(token)}`)
        .send({ code: "123456" });

      expect(res.status).toBe(403);
    }
  );

  it.each([["toString"], [""]])(
    "is refused in a mailed link: %j",
    async (sub) => {
      const token = signLink("verify", { sub, email: "a@b.test" }, "1h");

      const res = await request.post("/api/auth/verify").send({ token });

      expect(res.status).toBe(400);
    }
  );
});
// A guest session and an account session share the key and the audience, so only the shape of the
// subject and the type tell them apart: an account's id must never read as a guest name.
describe("what a cookie resolves to as a guest", () => {
  it("resolves the guest session the guest route issued, and only that", async () => {
    const guest = await guestSession(request);
    const account = await createUser();

    expect(resolveGuest(guest.cookie.split("=")[1])).toEqual({
      username: guest.username,
      guest: true
    });
    expect(
      resolveGuest(signSession({ _id: account.id, tokenVersion: 0 }))
    ).toBeNull();
  });
});

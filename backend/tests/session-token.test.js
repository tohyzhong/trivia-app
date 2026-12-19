import jwt from "jsonwebtoken";
import { afterEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import {
  connectClient,
  newClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { request } from "./helpers/testApp.js";
import {
  DEFAULT_PASSWORD,
  createUser,
  fixtures,
  loginAs
} from "./helpers/users.js";
import {
  ISSUER,
  decryptCookieValue,
  encryptCookieValue,
  signingSecret,
  resolveSession,
  sessionCookieName,
  signSession
} from "../utils/session.js";

const HOUR = 3600;
const DAY = 24 * HOUR;

const whoAmI = (cookie) => request.get("/api/auth/me").set("Cookie", cookie);

const tokenOf = (cookie) => cookie.split("=")[1].split(";")[0];
const decodeOf = (cookie) => jwt.decode(decryptCookieValue(tokenOf(cookie)));

const secondsNow = () => Math.floor(Date.now() / 1000);

/** The claims of a valid session token, without the fields that depend on when it was signed. */
const claimsToResign = (token) => {
  const claims = jwt.decode(token);
  delete claims.iat;
  delete claims.exp;
  return claims;
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
describe("what a session token carries", () => {
  it("names the account and the sign-in, not the role, email or bans", async () => {
    const user = await createUser({ role: "admin" });
    const cookie = await loginAs(request, user);

    const claims = decodeOf(cookie);

    // A staff session also records that it went through the second factor.
    expect(Object.keys(claims).sort()).toEqual([
      "amr",
      "aud",
      "authAt",
      "exp",
      "iat",
      "iss",
      "sub",
      "tv",
      "typ"
    ]);
    expect(claims).toMatchObject({
      typ: "session",
      sub: user.id,
      tv: 0,
      amr: ["pwd", "mfa"]
    });
  });
  it("carries no authentication method for a user account", async () => {
    const user = await createUser();
    const claims = decodeOf(await loginAs(request, user));

    expect(Object.keys(claims).sort()).toEqual([
      "aud",
      "authAt",
      "exp",
      "iat",
      "iss",
      "sub",
      "tv",
      "typ"
    ]);
  });
});
describe("the user a session resolves to", () => {
  it("carries the fields the guards read and no credentials", async () => {
    const { user } = await createUser({ role: "admin" });

    // A staff session carries the second factor; without it the session resolves to nothing.
    const { user: resolved } = await resolveSession(
      encryptCookieValue(signSession(user, undefined, true))
    );

    expect(resolved).toMatchObject({
      username: user.username,
      email: user.email,
      role: "admin",
      verified: true,
      chatBan: false,
      gameBan: false,
      tokenVersion: 0
    });
    expect(resolved).not.toHaveProperty("password");
    expect(resolved).not.toHaveProperty("previousPasswords");
  });
  it("reads an account stored without a role as a user", async () => {
    const { user } = await createUser();
    await User.collection.updateOne(
      { _id: user._id },
      { $unset: { role: "" } }
    );

    const { user: resolved } = await resolveSession(
      encryptCookieValue(signSession(user))
    );

    expect(resolved.role).toBe("user");
  });
});
describe("which tokens count as a session", () => {
  const validCookie = async () => {
    const user = await createUser();
    return { user, token: tokenOf(await loginAs(request, user)) };
  };
  const refused = async (token) =>
    (await whoAmI(`${sessionCookieName()}=${token}`)).status;

  it("refuses a cookie issued before sessions were database-backed", async () => {
    const user = await createUser();
    const old = jwt.sign(
      { id: user.id, username: user.username, role: "user" },
      process.env.JWT_SECRET,
      { expiresIn: "24h" }
    );

    expect(await refused(old)).toBe(401);
  });

  it.each([
    [
      "a token of another purpose",
      (claims) => jwt.sign({ ...claims, typ: "link" }, process.env.JWT_SECRET)
    ],
    [
      "a token signed with another key",
      (claims) => jwt.sign(claims, "some-other-key")
    ],
    [
      "a token signed with another algorithm",
      (claims) =>
        jwt.sign(claims, process.env.JWT_SECRET, { algorithm: "HS512" })
    ],
    [
      "a token for another audience",
      (claims) =>
        jwt.sign({ ...claims, aud: "elsewhere" }, process.env.JWT_SECRET)
    ],
    [
      "a token without its sign-in time",
      (claims) =>
        jwt.sign({ ...claims, authAt: undefined }, process.env.JWT_SECRET)
    ]
  ])("refuses %s", async (_, forge) => {
    const { token } = await validCookie();

    expect(
      await refused(
        encryptCookieValue(forge(claimsToResign(decryptCookieValue(token))))
      )
    ).toBe(401);
  });
  it("accepts the token the login route issued", async () => {
    const { token } = await validCookie();

    expect(await refused(token)).toBe(200);
  });
});
describe("signing keys can be rotated", () => {
  it("accepts a cookie signed with the previous key and signs new ones with the newest", async () => {
    vi.stubEnv("JWT_SECRETS", `new-secret, ${process.env.JWT_SECRET}`);

    expect((await whoAmI(fixtures.basic.cookie)).body.guest).toBe(false);
    const fresh = await loginAs(request, await createUser());
    expect(() =>
      jwt.verify(decryptCookieValue(tokenOf(fresh)), "new-secret")
    ).not.toThrow();
    expect(() =>
      jwt.verify(decryptCookieValue(tokenOf(fresh)), process.env.JWT_SECRET)
    ).toThrow();
  });
  it("falls back to JWT_SECRET when the list is empty", async () => {
    vi.stubEnv("JWT_SECRETS", "");

    expect((await whoAmI(fixtures.basic.cookie)).body.guest).toBe(false);
  });
  it("refuses a cookie signed with a key that was dropped from the list", async () => {
    vi.stubEnv("JWT_SECRETS", "new-secret");

    expect((await whoAmI(fixtures.basic.cookie)).status).toBe(401);
  });
});
describe("how long a session lasts", () => {
  const cookieIssued = (account, { issuedAgo, loggedInAgo = issuedAgo }) => {
    const now = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now - issuedAgo * 1000);
    const cookie = `${sessionCookieName()}=${encryptCookieValue(
      signSession(account.user, Math.floor(now / 1000) - loggedInAgo)
    )}`;
    vi.useRealTimers();
    return cookie;
  };

  it("leaves a session with more than 12 hours left as it is", async () => {
    const user = await createUser();

    const res = await whoAmI(cookieIssued(user, { issuedAgo: 2 * HOUR }));

    expect(res.body.guest).toBe(false);
    // No session cookie is re-issued (a CSRF token may still be issued).
    expect(
      res.headers["set-cookie"]?.some((c) =>
        c.startsWith(`${sessionCookieName()}=`)
      )
    ).toBeFalsy();
  });
  it("renews a session with under 12 hours left for another 24 hours, keeping its sign-in time", async () => {
    const user = await createUser();
    const issued = cookieIssued(user, {
      issuedAgo: 13 * HOUR,
      loggedInAgo: 3 * DAY
    });

    const res = await whoAmI(issued);

    expect(res.body.guest).toBe(false);
    const renewed = decodeOf(
      res.headers["set-cookie"].find((c) =>
        c.startsWith(`${sessionCookieName()}=`)
      )
    );
    expect(renewed.authAt).toBe(decodeOf(issued).authAt);
    expect(renewed.exp - secondsNow()).toBeGreaterThan(23 * HOUR);
  });
  it("ends a session 7 days after sign-in however recently it was renewed", async () => {
    const user = await createUser();

    const within = await whoAmI(
      cookieIssued(user, { issuedAgo: HOUR, loggedInAgo: 6 * DAY })
    );
    const past = await whoAmI(
      cookieIssued(user, { issuedAgo: HOUR, loggedInAgo: 8 * DAY })
    );

    expect(within.body.guest).toBe(false);
    expect(past.status).toBe(401);
  });
  it("puts the 7 day limit at the second: just under is accepted, just over is refused", async () => {
    const user = await createUser();

    const under = await whoAmI(
      cookieIssued(user, { issuedAgo: HOUR, loggedInAgo: 7 * DAY - 10 })
    );
    const over = await whoAmI(
      cookieIssued(user, { issuedAgo: HOUR, loggedInAgo: 7 * DAY + 1 })
    );

    expect(under.body.guest).toBe(false);
    expect(over.status).toBe(401);
  });
  it("refuses a token that is past its 24 hour expiry", async () => {
    const user = await createUser();

    const res = await whoAmI(cookieIssued(user, { issuedAgo: 25 * HOUR }));

    expect(res.status).toBe(401);
  });
});
describe("the session cookie", () => {
  const login = async () => {
    const user = await createUser();
    return request
      .post("/api/auth/login")
      .send({ username: user.username, password: DEFAULT_PASSWORD });
  };

  it("is HttpOnly, lasts 24 hours and is not Secure in development", async () => {
    const dev = (await login()).headers["set-cookie"][0];
    expect(dev).toMatch(/^token=[\w.-]+; Max-Age=86400; Path=\/;/);
    expect(dev).toContain("HttpOnly");
    expect(dev).toContain("SameSite=Lax");
    expect(dev).not.toContain("Secure");
    expect(dev).not.toContain("Domain");
  });
  it("is __Host-token in production, Secure, Path=/ and without Domain", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const res = await login();
    const cookie = res.headers["set-cookie"][0];

    expect(cookie).toMatch(/^__Host-token=[\w.-]+;/);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=None");
    expect(cookie).not.toContain("Domain");
    expect((await whoAmI(cookie.split(";")[0])).body.guest).toBe(false);
  });
  it("is not accepted under the development name in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    expect((await whoAmI(fixtures.basic.cookie)).body).toEqual({ guest: true });
  });
  it("is cleared with the attributes it was set with", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const res = await request.post("/api/auth/logout");
    const cookie = res.headers["set-cookie"][0];

    expect(cookie).toMatch(/^__Host-token=;/);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=None");
    expect(cookie).not.toContain("Domain");
  });
});
describe("the socket handshake", () => {
  let server;
  let client;

  afterEach(async () => {
    client?.close();
    await server?.close();
  });

  const handshakeError = async (cookie) => {
    server = await startSocketServer();
    client = await newClient(server.url, cookie);
    return (await waitFor(client, "connect_error")).message;
  };

  it("accepts a live session", async () => {
    server = await startSocketServer();
    client = await connectClient(server.url, fixtures.basic.cookie);

    expect(client.connected).toBe(true);
  });
  it("rejects a reset token", async () => {
    const user = await createUser();
    await request.post("/api/auth/forgotpassword").send({ email: user.email });
    const token = tokenFromMail(mail.to(user.email).at(-1));

    expect(await handshakeError(`${sessionCookieName()}=${token}`)).toBe(
      "Authentication error"
    );
  });
  it("rejects a session of an account that no longer exists", async () => {
    const user = await createUser();
    await User.deleteOne({ _id: user.id });

    expect(await handshakeError(user.cookie)).toBe("Authentication error");
  });
  it("rejects a session issued before the account signed out everywhere", async () => {
    const user = await createUser();
    await User.updateOne({ _id: user.id }, { $inc: { tokenVersion: 1 } });

    expect(await handshakeError(user.cookie)).toBe("Authentication error");
  });
  it("rejects a connection without a cookie", async () => {
    expect(await handshakeError("")).toBe("Authentication error");
  });
  it("answers a failed account lookup with a retryable error, not a rejected session", async () => {
    const lookup = vi.spyOn(User, "findById").mockImplementationOnce(() => {
      throw new Error("database unavailable");
    });

    expect(await handshakeError(fixtures.basic.cookie)).toBe(
      "Session check failed"
    );
    lookup.mockRestore();
  });
});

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
    (await whoAmI(cookie)).status,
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

import jwt from "jsonwebtoken";
import { resetLimits } from "../utils/limits.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const NEW_EMAIL = "fresh@example.test";
const NEW_PASSWORD = "Fresh1password";
const ACTION_ROUTE = "/api/settings/verify-action";

let user;

beforeEach(async () => {
  user = await createUser({ username: "linkuser", verified: false });
});

/** Runs `send` and returns the token of the last mail it caused to `to`. */
async function tokenMailedTo(to, send) {
  const before = mail.to(to).length;
  const res = await send();
  expect(res.status).toBe(200);
  const sent = mail.to(to);
  expect(sent.length).toBe(before + 1);
  return tokenFromMail(sent.at(-1));
}

const signedIn = (path, body) =>
  request.post(path).set("Cookie", user.cookie).send(body);

const issue = {
  reset: () =>
    tokenMailedTo(user.email, () =>
      request.post("/api/auth/forgotpassword").send({ email: user.email })
    ),
  verify: () =>
    tokenMailedTo(user.email, () =>
      request
        .post("/api/auth/send-verification-email")
        .send({ username: user.username })
    ),
  "change-email": (to = NEW_EMAIL) =>
    tokenMailedTo(to, () =>
      signedIn("/api/settings/change-email", {
        username: user.username,
        newEmail: to
      })
    ),
  "change-password": () =>
    tokenMailedTo(user.email, () =>
      signedIn("/api/settings/change-password", { username: user.username })
    ),
  "delete-account": () =>
    tokenMailedTo(user.email, () =>
      signedIn("/api/settings/delete-account", { username: user.username })
    )
};

// Every route that consumes a link, with the one purpose it accepts.
const consumers = {
  verifyreset: {
    purpose: "reset",
    send: (token) => request.post("/api/auth/verifyreset").send({ token })
  },
  resetpassword: {
    purpose: "reset",
    send: (token) =>
      request
        .post("/api/auth/resetpassword")
        .send({ token, password: NEW_PASSWORD })
  },
  verify: {
    purpose: "verify",
    send: (token) => request.post("/api/auth/verify").send({ token })
  },
  "verify-action change-email": {
    purpose: "change-email",
    send: (token) =>
      request.post(ACTION_ROUTE).send({ token, action: "change-email" })
  },
  "verify-action change-password": {
    purpose: "change-password",
    send: (token) =>
      request.post(ACTION_ROUTE).send({
        token,
        action: "change-password",
        newPassword: NEW_PASSWORD
      })
  },
  "verify-action delete-account": {
    purpose: "delete-account",
    send: (token) =>
      request.post(ACTION_ROUTE).send({ token, action: "delete-account" })
  }
};

const statuses = (results) => results.map((res) => res.status).sort();

describe("links: purpose scope", () => {
  const foreign = Object.entries(consumers).flatMap(([route, { purpose }]) =>
    Object.keys(issue)
      .filter((other) => other !== purpose)
      .map((other) => [route, other])
  );

  it.each(foreign)(
    "%s refuses a %s link and changes nothing",
    async (route, linkPurpose) => {
      const token = await issue[linkPurpose]();
      const before = await User.findById(user.id).lean();

      const res = await consumers[route].send(token);

      expect(res.status).toBe(400);
      expect(await User.findById(user.id).lean()).toEqual(before);
      expect(await Profile.countDocuments({ username: user.username })).toBe(1);
    }
  );

  it.each(Object.entries(consumers))(
    "%s accepts its own link",
    async (route, { purpose, send }) => {
      const res = await send(await issue[purpose]());
      expect(res.status).toBe(200);
    }
  );
});

describe("links: shape", () => {
  it.each(Object.keys(issue))(
    "the %s mail carries the token in the fragment, not the query",
    async (purpose) => {
      await issue[purpose]();
      const { html } = mail.sent.find((message) => /token=/.test(message.html));
      expect(html).toMatch(/href="[^"]*#token=[\w.-]+"/);
      expect(html).not.toMatch(/[?&]token=/);
    }
  );
});

describe("links: bound to the password", () => {
  it("a reset link works once", async () => {
    const token = await issue.reset();
    expect((await consumers.resetpassword.send(token)).status).toBe(200);

    const again = await consumers.resetpassword.send(token);
    expect(again.status).toBe(400);
    expect(again.body.error).toBe("This token has already been used.");
  });

  it("two parallel uses of one reset link succeed once", async () => {
    const token = await issue.reset();
    const results = await concurrently(2, (index) =>
      request
        .post("/api/auth/resetpassword")
        .send({ token, password: `Parallel${index}pass` })
    );
    expect(statuses(results)).toEqual([200, 400]);

    const winner = results.findIndex((res) => res.status === 200);
    const login = await request
      .post("/api/auth/login")
      .send({ username: user.username, password: `Parallel${winner}pass` });
    expect(login.status).toBe(200);
  });

  it("a reset link fails once the password it was issued for has changed", async () => {
    const reset = await issue.reset();
    const change = await issue["change-password"]();
    expect(
      (await consumers["verify-action change-password"].send(change)).status
    ).toBe(200);

    const res = await consumers.resetpassword.send(reset);
    expect(res.status).toBe(400);
    const login = await request
      .post("/api/auth/login")
      .send({ username: user.username, password: NEW_PASSWORD });
    expect(login.status).toBe(200);
    const check = await consumers.verifyreset.send(reset);
    expect(check.status).toBe(400);
  });

  it("a reset also signs the account out everywhere", async () => {
    const before = (await User.findById(user.id)).tokenVersion ?? 0;
    await consumers.resetpassword.send(await issue.reset());
    expect((await User.findById(user.id)).tokenVersion).toBe(before + 1);
  });

  it("two parallel uses of one change-password link succeed once", async () => {
    const token = await issue["change-password"]();
    const results = await concurrently(2, (index) =>
      request.post(ACTION_ROUTE).send({
        token,
        action: "change-password",
        newPassword: `Parallel${index}pass`
      })
    );
    expect(statuses(results)).toEqual([200, 400]);
  });

  it("a change-password link fails after a reset changed the password", async () => {
    const change = await issue["change-password"]();
    await consumers.resetpassword.send(await issue.reset());

    const res = await consumers["verify-action change-password"].send(change);
    expect(res.status).toBe(400);
  });

  it("keeps the last three passwords after a reset", async () => {
    for (const password of ["Second1pass", "Third1pass", "Fourth1pass"]) {
      const token = await issue.reset();
      const res = await request
        .post("/api/auth/resetpassword")
        .send({ token, password });
      expect(res.status).toBe(200);
    }
    expect((await User.findById(user.id)).previousPasswords).toHaveLength(3);
  });

  it("refuses the last three passwords again and frees the one before them", async () => {
    const resetTo = async (password) => {
      // Seven resets in a row would meet the reset rate limit; this test is about the history.
      resetLimits();
      return request
        .post("/api/auth/resetpassword")
        .send({ token: await issue.reset(), password });
    };
    for (const password of [
      "Second1pass",
      "Third1pass",
      "Fourth1pass",
      "Fifth1pass"
    ]) {
      expect((await resetTo(password)).status).toBe(200);
    }

    // The last three are Third, Fourth and Fifth; Second has dropped out of the history.
    expect((await resetTo("Fifth1pass")).status).toBe(400);
    expect((await resetTo("Third1pass")).status).toBe(400);
    expect((await resetTo("Second1pass")).status).toBe(200);
  });

  it("carries only a short tail of the password hash in a link, less than its digest", async () => {
    const { ph } = jwt.decode(await issue.reset());

    const { password } = await User.findById(user.id);
    expect(ph.length).toBeGreaterThan(0);
    expect(password.endsWith(ph)).toBe(true);
    // A bcrypt hash ends in a 31-character digest; the link must not carry all of it.
    expect(ph.length).toBeLessThan(31);
  });
});

describe("links: bound to the email", () => {
  it("a change-email link works once, and an older one fails after it", async () => {
    const first = await issue["change-email"]("first@example.test");
    const second = await issue["change-email"]("second@example.test");
    const send = (token) =>
      request.post(ACTION_ROUTE).send({ token, action: "change-email" });

    expect((await send(first)).status).toBe(200);
    expect((await send(second)).status).toBe(400);
    expect((await send(first)).status).toBe(400);
    expect((await User.findById(user.id)).email).toBe("first@example.test");
  });

  it("two parallel uses of one change-email link succeed once", async () => {
    const token = await issue["change-email"]();
    const results = await concurrently(2, () =>
      consumers["verify-action change-email"].send(token)
    );
    expect(statuses(results)).toEqual([200, 400]);
    expect((await User.findById(user.id)).email).toBe(NEW_EMAIL);
  });

  it("a verify link fails once the email it was issued for has changed", async () => {
    const verify = await issue.verify();
    const change = await issue["change-email"]();
    await consumers["verify-action change-email"].send(change);

    const res = await consumers.verify.send(verify);
    expect(res.status).toBe(400);
    expect((await User.findById(user.id)).verified).toBe(false);
  });

  it("a verify link verifies the account", async () => {
    await consumers.verify.send(await issue.verify());
    expect((await User.findById(user.id)).verified).toBe(true);
  });

  it("a change-email link to an address in use changes nothing and stays usable after the address is freed", async () => {
    const taken = await createUser({ email: NEW_EMAIL });
    const token = await issue["change-email"]();

    const refused = await consumers["verify-action change-email"].send(token);
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe("Email is already in use");
    expect((await User.findById(user.id)).email).toBe(user.email);

    await User.deleteOne({ _id: taken.id });
    expect(
      (await consumers["verify-action change-email"].send(token)).status
    ).toBe(200);
  });
});

describe("links: bound to the mailbox", () => {
  it.each([
    ["reset", "resetpassword"],
    ["change-password", "verify-action change-password"],
    ["delete-account", "verify-action delete-account"]
  ])(
    "a %s link fails once the account email changed",
    async (purpose, route) => {
      const link = await issue[purpose]();
      const change = await issue["change-email"]();
      await consumers["verify-action change-email"].send(change);
      const before = await User.findById(user.id).lean();

      const res = await consumers[route].send(link);

      expect(res.status).toBe(400);
      expect(await User.findById(user.id).lean()).toEqual(before);
      expect(before.email).toBe(NEW_EMAIL);
    }
  );
});

describe("links: signing the browser out", () => {
  it.each(["resetpassword", "verify-action change-password"])(
    "%s clears the session cookie",
    async (route) => {
      const { purpose, send } = consumers[route];

      const res = await send(await issue[purpose]());

      expect(res.status).toBe(200);
      expect(res.headers["set-cookie"].join()).toMatch(/token=;/);
    }
  );
});

describe("links: change-email and the password", () => {
  it("a change-email link fails after a password reset and changes nothing", async () => {
    const change = await issue["change-email"]();
    await consumers.resetpassword.send(await issue.reset());

    const res = await consumers["verify-action change-email"].send(change);

    expect(res.status).toBe(400);
    expect((await User.findById(user.id)).email).toBe(user.email);
  });
});

describe("links: delete-account", () => {
  it("two parallel uses of one delete-account link succeed once", async () => {
    const token = await issue["delete-account"]();
    const results = await concurrently(2, () =>
      consumers["verify-action delete-account"].send(token)
    );
    expect(results.filter((res) => res.status === 200)).toHaveLength(1);
    expect(await User.countDocuments({ _id: user.id })).toBe(0);
  });
});

describe("links: signing key", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("works with only JWT_SECRETS set", async () => {
    vi.stubEnv("JWT_SECRET", undefined);
    vi.stubEnv("JWT_SECRETS", "rotated-key");

    const signup = await request.post("/api/auth/register").send({
      email: "newcomer@example.test",
      username: "newcomer",
      password: "Newcomer1pass"
    });
    expect(signup.status).toBe(201);
    const reset = await consumers.resetpassword.send(await issue.reset());
    expect(reset.status).toBe(200);
  });

  it("drops pending links when the signing key rotates", async () => {
    const token = await issue.reset();
    vi.stubEnv("JWT_SECRETS", "rotated-key");

    expect((await consumers.resetpassword.send(token)).status).toBe(400);
  });
});

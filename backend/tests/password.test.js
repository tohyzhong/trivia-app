import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { isBreached } from "../utils/password.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, createUser, loginAs } from "./helpers/users.js";

const sha1 = (text) =>
  createHash("sha1").update(text).digest("hex").toUpperCase();
// A range answer for any other password of the same prefix, so a hit has to match the suffix.
const OTHER_ENTRY = "0018A45C4D1DEF81644B54AB7F969B88D65";
const rangeOf = (plain, count) =>
  `${OTHER_ENTRY}:1\r\n${sha1(plain).slice(5)}:${count}\r\n`;

const refused = () =>
  Object.assign(new TypeError("fetch failed"), {
    cause: { code: "ECONNREFUSED" }
  });

// What the range API answers for a password, by the case a fixture row names.
const SERVICES = {
  miss: () => new Response(`${OTHER_ENTRY}:1\r\n`),
  hit: (plain) => new Response(rangeOf(plain, 3861)),
  // Padding rows carry a zero count and are not breaches.
  padded: (plain) => new Response(rangeOf(plain, 0)),
  refused: () => {
    throw refused();
  },
  unavailable: () => new Response("", { status: 503 }),
  // A captive portal or proxy answers 200 with a page, not a list.
  notAList: () => new Response("<html>Sign in to the network</html>")
};

const stubService = (service, plain) => {
  const fetchStub = vi.fn(async () => SERVICES[service](plain));
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
};

afterEach(() => vi.restoreAllMocks());

// One list of passwords, run through every route that sets one.
const twoByte = "é"; // 2 UTF-8 bytes
const emoji = "😀"; // 4 UTF-8 bytes, 2 UTF-16 units
const PASSWORDS = [
  ["11 characters", "abcdefghijk", "miss", false, /at least 12 characters/],
  ["12 characters, no digit or capital", "abcdefghijkl", "miss", true],
  ["a long phrase with spaces", "correct horse battery", "miss", true],
  ["72 ASCII bytes", "a".repeat(72), "miss", true],
  ["73 ASCII bytes", "a".repeat(73), "miss", false, /at most 72 bytes/],
  ["72 bytes of two-byte characters", twoByte.repeat(36), "miss", true],
  [
    "74 bytes of two-byte characters",
    twoByte.repeat(37),
    "miss",
    false,
    /at most 72 bytes/
  ],
  ["12 emoji, 48 bytes", emoji.repeat(12), "miss", true],
  [
    "11 emoji, fewer than 12 characters",
    emoji.repeat(11),
    "miss",
    false,
    /at least 12 characters/
  ],
  ["18 emoji, 72 bytes", emoji.repeat(18), "miss", true],
  ["19 emoji, 76 bytes", emoji.repeat(19), "miss", false, /at most 72 bytes/],
  ["a breached password", "Summer2024ish!", "hit", false, /data breach/],
  ["a padding row for the password", "Winter2024ish!", "padded", true],
  ["a breach service that refuses", "Autumn2024ish!", "refused", true],
  ["a breach service that answers 503", "Spring2024ish!", "unavailable", true],
  [
    "a breach service that answers a web page",
    "Monsoon2024ish!",
    "notAList",
    true
  ]
];

// A password every route accepts, sent again after a rejection to show the rejection spent nothing.
const RETRY_PASSWORD = "a fresh valid passphrase";

let sequence = 0;
const nextAccount = () => {
  sequence += 1;
  return {
    username: `policy${sequence}`,
    email: `policy${sequence}@example.test`
  };
};

// Each route sends `password` and returns its answer, whether it wrote anything, and `retry`, which sends
// another password the same way (the same reset link, the same account name).
const ROUTES = {
  async register(password) {
    const account = nextAccount();
    const retry = (next) =>
      request.post("/api/auth/register").send({ ...account, password: next });
    return {
      res: await retry(password),
      written: async () =>
        (await User.countDocuments({ username: account.username })) > 0,
      retry
    };
  },
  async reset(password) {
    const user = await createUser();
    const stored = () => User.findById(user.id).then(passwordState);
    const before = await stored();
    await request.post("/api/auth/forgotpassword").send({ email: user.email });
    const token = tokenFromMail(mail.to(user.email).at(-1));
    const retry = (next) =>
      request.post("/api/auth/resetpassword").send({ token, password: next });
    return {
      res: await retry(password),
      written: async () => (await stored()) !== before,
      retry
    };
  },
  async change(password) {
    const user = await createUser();
    const stored = () => User.findById(user.id).then(passwordState);
    const cookie = await loginAs(request, user);
    const before = await stored();
    await request
      .post("/api/settings/change-password")
      .set("Cookie", cookie)
      .send({ username: user.username, currentPassword: DEFAULT_PASSWORD });
    const token = tokenFromMail(mail.to(user.email).at(-1));
    const retry = (next) =>
      request.post("/api/settings/verify-action").send({
        token,
        action: "change-password",
        newPassword: next
      });
    return {
      res: await retry(password),
      written: async () => (await stored()) !== before,
      retry
    };
  }
};

const passwordState = ({ password, tokenVersion }) =>
  JSON.stringify({ password, tokenVersion });

describe("one password policy for register, reset and change", () => {
  describe.each(Object.entries(ROUTES))("%s", (_, run) => {
    it.each(PASSWORDS)(
      "treats %s as the other routes do",
      async (_label, password, service, accepted, message) => {
        stubService(service, password);
        vi.spyOn(console, "warn").mockImplementation(() => {});

        const { res, written, retry } = await run(password);

        expect(await written()).toBe(accepted);
        if (accepted) {
          expect([200, 201]).toContain(res.status);
        } else {
          expect(res.status).toBe(400);
          expect(res.body.errors[0].msg).toMatch(message);
          // Nothing was spent: the same link or account name still takes a valid password.
          expect([200, 201]).toContain((await retry(RETRY_PASSWORD)).status);
        }
      }
    );
  });

  it("refuses a password that is not text on every route", async () => {
    for (const run of Object.values(ROUTES)) {
      expect((await run(123456789012)).res.status).toBe(400);
    }
  });

  it("still signs in an account stored with a short password that has no digit or capital", async () => {
    const user = await createUser({ password: await bcrypt.hash("abc", 4) });

    const res = await request
      .post("/api/auth/login")
      .send({ username: user.username, password: "abc" });

    expect(res.status).toBe(200);
  });
});

describe("isBreached", () => {
  // The SHA-1 of "password" is 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8 (published test vector).
  const PREFIX = "5BAA6";
  const SUFFIX = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";

  it("sends only the 5-character prefix, with padding and a 2 second limit", async () => {
    const fetchStub = vi.fn(
      async () => new Response(`${OTHER_ENTRY}:1\r\n${SUFFIX}:9545824\r\n`)
    );
    vi.stubGlobal("fetch", fetchStub);

    expect(await isBreached("password")).toBe(true);

    const [url, init] = fetchStub.mock.calls[0];
    expect(String(url)).toBe(`https://api.pwnedpasswords.com/range/${PREFIX}`);
    expect(init.headers["Add-Padding"]).toBe("true");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("is false when the prefix list has no row for the suffix", async () => {
    stubService("miss", "password");
    expect(await isBreached("password")).toBe(false);
  });

  it("is false for a zero-count padding row", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response(`${SUFFIX}:0\r\n${OTHER_ENTRY}:0\r\n`)
    );
    expect(await isBreached("password")).toBe(false);
  });

  describe("when the check cannot finish", () => {
    const SECRET = "tr0ub4dor-xylophone";

    // The log line may name the failure, never the password, its hash or the prefix that was sent.
    const expectOneCleanLog = (warn) => {
      expect(warn).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(warn.mock.calls);
      const hash = sha1(SECRET);
      for (const secret of [SECRET, hash, hash.slice(0, 5), hash.slice(5)])
        expect(logged.toUpperCase()).not.toContain(secret.toUpperCase());
    };

    it("gives up after 2 seconds and answers false", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubGlobal(
        "fetch",
        (_url, { signal }) =>
          new Promise((_, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason))
          )
      );
      const started = Date.now();

      expect(await isBreached(SECRET)).toBe(false);

      expect(Date.now() - started).toBeGreaterThanOrEqual(1900);
      expect(Date.now() - started).toBeLessThan(4000);
      expectOneCleanLog(warn);
    }, 8000);

    it.each([
      ["refused", "Breached-password check skipped: ECONNREFUSED"],
      ["unavailable", "Breached-password check skipped"],
      ["notAList", "Breached-password check skipped"]
    ])("answers false when the service is %s", async (service, line) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      stubService(service, SECRET);

      expect(await isBreached(SECRET)).toBe(false);

      expectOneCleanLog(warn);
      expect(warn.mock.calls[0][0]).toContain(line);
    });
  });
});

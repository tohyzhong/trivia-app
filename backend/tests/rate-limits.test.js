import { afterEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import { mailer } from "../utils/mail.js";
import { clientKey, hit, trackedKeys } from "../utils/limits.js";
import { trustProxyHops } from "../utils/http.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const LOGIN = "/api/auth/login";
const wrongLogin = (username, ip) =>
  request
    .post(LOGIN)
    .set("X-Forwarded-For", ip ?? "10.0.0.1")
    .send({ username, password: "Wrong-Pass-1" });

const forgot = (email, ip = "10.0.0.1") =>
  request
    .post("/api/auth/forgotpassword")
    .set("X-Forwarded-For", ip)
    .send({ email });

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.RATE_LIMIT_FACTOR;
});

describe("hit", () => {
  it("allows up to the limit, then refuses until the window ends", () => {
    const first = hit("k", 2, 1000, 0);
    hit("k", 2, 1000, 10);
    const third = hit("k", 2, 1000, 20);

    expect(first.allowed).toBe(true);
    expect(third.allowed).toBe(false);
    expect(third.retryAfter).toBe(1);
    expect(hit("k", 2, 1000, 1000).allowed).toBe(true);
  });

  it("scales the limit by RATE_LIMIT_FACTOR", () => {
    process.env.RATE_LIMIT_FACTOR = "3";
    const results = [0, 1, 2, 3].map(() => hit("scaled", 1, 1000, 0).allowed);

    expect(results).toEqual([true, true, true, false]);
  });
});

describe("login limits", () => {
  it("answers 429 with Retry-After for the 21st login attempt from one address", async () => {
    const statuses = [];
    for (let i = 0; i < 21; i++)
      statuses.push((await wrongLogin(`nobody${i}`)).status);

    expect(statuses.slice(0, 20).every((status) => status < 429)).toBe(true);
    expect(statuses[20]).toBe(429);
    const blocked = await wrongLogin("nobody-else");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    // Twenty unknown users each cost one full-cost password check.
  }, 30_000);

  it("stops 300 wrong passwords long before the end", async () => {
    const statuses = [];
    for (let i = 0; i < 300; i++)
      statuses.push((await wrongLogin("somebody")).status);

    expect(
      statuses.filter((status) => status === 429).length
    ).toBeGreaterThanOrEqual(280);
  });

  it("limits attempts per username, whatever the case or the address", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++)
      statuses.push(
        (await wrongLogin(i % 2 ? "Victim" : "victim", `10.0.1.${i}`)).status
      );

    expect(statuses.slice(0, 10).every((status) => status < 429)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect((await wrongLogin("another", "10.0.2.1")).status).toBeLessThan(429);
  });

  it("still lets the right password in after a few wrong ones", async () => {
    const player = await createUser();
    await wrongLogin(player.username);

    const res = await request
      .post(LOGIN)
      .send({ username: player.username, password: player.password });

    expect(res.status).toBe(200);
  });
});

describe("default limit per address", () => {
  it("answers 429 once an address is over the limit, and counts addresses apart", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    const ping = (ip) =>
      request
        .get("/api/auth/ping")
        .set("X-Forwarded-For", ip)
        .set("Cookie", fixtures.basic.cookie);

    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await ping("10.1.0.1")).status);

    expect(statuses.slice(0, 6)).not.toContain(429);
    expect(statuses[6]).toBe(429);
    expect((await ping("10.1.0.2")).status).not.toBe(429);
  });

  it("never turns away the payment provider's webhook", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    for (let i = 0; i < 10; i++)
      await request.post("/api/shop/webhook").send("{}");

    const res = await request
      .post("/api/shop/webhook")
      .set("Content-Type", "application/json")
      .send("{}");

    expect(res.status).not.toBe(429);
  });
});

describe("mail limits", () => {
  it("sends no more than 3 reset mails to one address in an hour", async () => {
    const victim = await createUser({ email: "victim@example.test" });

    const statuses = [];
    for (let i = 0; i < 20; i++)
      statuses.push((await forgot(victim.email, `10.2.0.${i}`)).status);

    expect(mail.to(victim.email)).toHaveLength(3);
    expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
    expect(statuses.slice(3).every((status) => status === 429)).toBe(true);
  });

  it("answers 429 with Retry-After once an address asks for more than 10 mails in an hour", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++)
      statuses.push((await forgot(`nobody${i}@example.test`)).status);

    expect(statuses.slice(0, 10)).not.toContain(429);
    expect(statuses[10]).toBe(429);
  });

  it("applies the same address limit to the contact form", async () => {
    const send = () =>
      request
        .post("/api/settings/contact")
        .set("X-Forwarded-For", "10.3.0.1")
        .send({
          name: "Pat",
          email: "pat@example.test",
          subject: "Hi",
          message: "Hello"
        });

    const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push((await send()).status);

    expect(statuses[10]).toBe(429);
  });

  it("refuses the 4th mail to one address in an hour but not another address", async () => {
    const message = (to) => ({ to, subject: "s", html: "<p>x</p>" });

    const results = [];
    for (let i = 0; i < 4; i++)
      results.push(await mailer.sendMail(message("pat@example.test")));

    expect(results).toEqual([true, true, true, false]);
    expect(await mailer.sendMail(message("sam@example.test"))).toBe(true);
    expect(mail.to("pat@example.test")).toHaveLength(3);
  });

  it("lets the admin inbox take more than 3 mails an hour", async () => {
    const sent = [];
    for (let i = 0; i < 5; i++)
      sent.push(
        await mailer.sendMail({ to: "therizzquiz@gmail.com", subject: "s" })
      );

    expect(sent).toEqual([true, true, true, true, true]);
  });
});

describe("body and error handling", () => {
  it("refuses a body over 20 kB with a JSON error that carries a request id", async () => {
    const res = await request
      .post(LOGIN)
      .send({ username: "x", password: "y".repeat(25_000) });

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      message: "Request body too large.",
      requestId: res.headers["x-request-id"]
    });
  });

  it("answers 400 to a login with no body", async () => {
    const res = await request.post(LOGIN);

    expect(res.status).toBe(400);
  });

  it("answers 400, not 500, to a signed-in call with no body", async () => {
    const res = await request
      .post("/api/questions/request")
      .set("Cookie", fixtures.basic.cookie);

    expect(res.status).toBe(400);
  });

  it("hides an unexpected error and still names the request", async () => {
    vi.spyOn(User, "findById").mockImplementation(() => {
      throw new Error("lookup failed at /srv/app/session.js");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request
      .get("/api/auth/ping")
      .set("Cookie", fixtures.basic.cookie);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      message: "Server error",
      requestId: res.headers["x-request-id"]
    });
    expect(JSON.stringify(res.body)).not.toMatch(/lookup|\.js/);
  });

  it("gives every response its own request id", async () => {
    const first = await request.get("/api/auth/ping");
    const second = await request.get("/api/auth/ping");

    expect(first.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(first.headers["x-request-id"]).not.toBe(
      second.headers["x-request-id"]
    );
  });
});

describe("sweeping", () => {
  it("drops expired keys at most once a minute", () => {
    for (const key of ["a", "b", "c"]) hit(key, 1, 1000, 0);
    // Keys past the old 10,000 threshold are not needed: the sweep is time-based.
    hit("d", 1, 1000, 2000);
    expect(trackedKeys()).toBe(4);

    hit("e", 1, 1000, 61_000);

    expect(trackedKeys()).toBe(1);

    // "e" ran out at 62 000, but the last sweep was only 2 s ago, so it is still held.
    hit("f", 1, 1000, 63_000);
    expect(trackedKeys()).toBe(2);
  });
});

describe("client address keys", () => {
  it.each([
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.45", "203.0.113.45"],
    ["2001:db8::ffff:203.0.113.7", "2001:db8:0:0::/64"],
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2::/64"],
    ["2001:DB8:1:2::1", "2001:db8:1:2::/64"],
    ["2001:db8:0:0:1::5", "2001:db8:0:0::/64"],
    ["2001:0db8:0001:0002:0000:0000:0000:0001", "2001:db8:1:2::/64"],
    ["2001:0db8:0000:0000:0000:0000:0000:0001", "2001:db8:0:0::/64"],
    ["2001:db8::1:2:3:4:5", "2001:db8:0:1::/64"],
    ["1::2:3:4:5:6:7", "1:0:2:3::/64"],
    ["::1", "0:0:0:0::/64"]
  ])("keys %s as %s", (ip, key) => {
    expect(clientKey(ip)).toBe(key);
  });

  it("does not take a longer string for the IPv4 address it begins with", () => {
    expect(clientKey("::ffff:203.0.113.7.9")).not.toBe("203.0.113.7");
  });

  it("counts every address in one IPv6 /64 as one client", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    const ping = (ip) =>
      request.get("/api/auth/ping").set("X-Forwarded-For", ip);

    const statuses = [];
    for (let i = 0; i < 7; i++)
      statuses.push((await ping(`2001:db8:5:6:${i}::${i}`)).status);

    expect(statuses[6]).toBe(429);
    expect((await ping("2001:db8:5:7::1")).status).not.toBe(429);
  });

  it("counts an IPv4-mapped address like the IPv4 address", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    const ping = (ip) =>
      request.get("/api/auth/ping").set("X-Forwarded-For", ip);
    for (let i = 0; i < 6; i++) await ping("198.51.100.9");

    expect((await ping("::ffff:198.51.100.9")).status).toBe(429);
  });
});

describe("cross-origin responses", () => {
  const origin = "http://localhost:5173";

  it("carry CORS headers on a 429 and expose Retry-After and X-Request-Id", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    for (let i = 0; i < 6; i++)
      await request.get("/api/auth/ping").set("Origin", origin);

    const res = await request.get("/api/auth/ping").set("Origin", origin);

    expect(res.status).toBe(429);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
    expect(res.headers["access-control-expose-headers"]).toMatch(
      /Retry-After.*X-Request-Id|X-Request-Id.*Retry-After/
    );
  });

  it("carry CORS headers on a 413", async () => {
    const res = await request
      .post(LOGIN)
      .set("Origin", origin)
      .send({ username: "x", password: "y".repeat(25_000) });

    expect(res.status).toBe(413);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
  });

  it("do not count preflight requests", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    for (let i = 0; i < 20; i++)
      await request
        .options("/api/auth/login")
        .set("Origin", origin)
        .set("Access-Control-Request-Method", "POST");

    const res = await request.get("/api/auth/ping");

    expect(res.status).not.toBe(429);
  });
});

describe("login budget by username", () => {
  it("is not used up by successful logins", async () => {
    const player = await createUser();
    const login = (password) =>
      request
        .post(LOGIN)
        .set("X-Forwarded-For", `10.7.0.${Math.floor(Math.random() * 250)}`)
        .send({ username: player.username, password });

    const statuses = [];
    for (let i = 0; i < 12; i++)
      statuses.push((await login(player.password)).status);

    expect(statuses.every((status) => status === 200)).toBe(true);
    for (let i = 0; i < 10; i++) await login("Wrong-Pass-1");
    expect((await login("Wrong-Pass-1")).status).toBe(429);
    // Twelve logins check a hash of the production cost.
  }, 30_000);
});

describe("webhook exemption", () => {
  it("covers the webhook path, with or without a trailing slash, and nothing else", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    for (let i = 0; i < 6; i++) await request.get("/api/shop/webhook-other");

    expect(
      (await request.post("/api/shop/webhook").send("{}")).status
    ).not.toBe(429);
    expect(
      (await request.post("/api/shop/webhook/").send("{}")).status
    ).not.toBe(429);
    expect((await request.get("/api/shop/webhook-other")).status).toBe(429);
    expect((await request.get("/api/other/shop/webhook")).status).toBe(429);
  });
});

describe("trustProxyHops", () => {
  it("defaults to 1 and reads a whole number of hops", () => {
    expect(trustProxyHops({})).toBe(1);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: "2" })).toBe(2);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: "0" })).toBe(0);
    expect(trustProxyHops({ TRUST_PROXY_HOPS: "12" })).toBe(12);
  });

  it.each(["-1", "1.5", "abc", ""])("refuses %j", (value) => {
    expect(() => trustProxyHops({ TRUST_PROXY_HOPS: value })).toThrow(
      /TRUST_PROXY_HOPS/
    );
  });
});

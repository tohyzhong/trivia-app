import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logSecurity } from "../utils/logger.js";
import { moderate } from "./helpers/accountRequests.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, DEFAULT_PASSWORD, fixtures } from "./helpers/users.js";

const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug"];
let output;

beforeEach(() => {
  output = CONSOLE_METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {})
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

const everything = () =>
  output.flatMap((spy) => spy.mock.calls.flat().map(String)).join("\n");

const events = () =>
  everything()
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line));

const eventsNamed = (name) => events().filter(({ event }) => event === name);

describe("logSecurity", () => {
  it("writes one JSON line and leaves out secrets and full email addresses", () => {
    logSecurity("probe", {
      reqId: "req-1",
      actor: "admin",
      password: "AllowedPassword-SECRET",
      token: "tok-SECRET",
      authorization: "Bearer SECRET",
      target: "mail jane.doe@example.com now"
    });

    const lines = everything().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      event: "probe",
      reqId: "req-1",
      actor: "admin",
      target: "mail j***@example.com now"
    });
    expect(lines[0]).not.toMatch(/SECRET|jane\.doe/);
  });
});

describe("security events", () => {
  it("logs a login success with the account and a failure without what was typed", async () => {
    const player = await createUser();

    const ok = await request
      .post("/api/auth/login")
      .send({ username: player.username, password: DEFAULT_PASSWORD });
    const bad = await request
      .post("/api/auth/login")
      .send({ username: "ghost-XYZ", password: "WrongPassword!123" });

    expect(ok.status).toBe(200);
    expect(eventsNamed("login_success")).toEqual([
      expect.objectContaining({
        reqId: ok.headers["x-request-id"],
        username: player.username
      })
    ]);
    const [failure] = eventsNamed("login_failure");
    expect(failure).toMatchObject({
      reqId: bad.headers["x-request-id"],
      status: 401
    });
    expect(everything()).not.toMatch(/ghost-XYZ|WrongPassword!123/);
    expect(everything()).not.toContain(DEFAULT_PASSWORD);
  });

  it("logs a password reset and leaves the link token and the new password out of every log line", async () => {
    const player = await createUser();
    await request
      .post("/api/auth/forgotpassword")
      .send({ email: player.email });
    const token = tokenFromMail(mail.to(player.email).at(-1));

    const reset = await request
      .post("/api/auth/resetpassword")
      .send({ token, password: "Brand-New-Secret-9142" });

    expect(reset.status).toBe(200);
    expect(eventsNamed("password_reset")).toEqual([
      expect.objectContaining({ reqId: reset.headers["x-request-id"] })
    ]);
    expect(everything()).not.toContain(token);
    expect(everything()).not.toContain("Brand-New-Secret-9142");
  });

  it("matches the route a request took, whatever its case or trailing slash", async () => {
    const player = await createUser();
    // The guard matches public paths by exact case, so only a signed-in request reaches the route by a case variant.
    const signedIn = (path) => request.post(path).set("Cookie", player.cookie);
    const credentials = (password) => ({ username: player.username, password });

    const bad = await signedIn("/api/AUTH/Login/").send(
      credentials("Wrong-Pass-123")
    );
    const ok = await signedIn("/api/Auth/LOGIN").send(
      credentials(DEFAULT_PASSWORD)
    );
    await request
      .post("/api/auth/forgotpassword")
      .send({ email: player.email });
    const token = tokenFromMail(mail.to(player.email).at(-1));
    const reset = await signedIn("/api/auth/ResetPassword").send({
      token,
      password: "Brand-New-Secret-9142"
    });
    const refused = await request
      .post("/api/AUTH/Login")
      .send(credentials("Wrong-Pass-123"));

    expect([bad.status, ok.status, reset.status, refused.status]).toEqual([
      401, 200, 200, 401
    ]);
    // The guard's refusal of the signed-out case variant is a failed login attempt too.
    expect(eventsNamed("login_failure").map(({ reqId }) => reqId)).toEqual([
      bad.headers["x-request-id"],
      refused.headers["x-request-id"]
    ]);
    expect(eventsNamed("login_success")).toEqual([
      expect.objectContaining({ reqId: ok.headers["x-request-id"] })
    ]);
    expect(eventsNamed("password_reset")).toEqual([
      expect.objectContaining({ reqId: reset.headers["x-request-id"] })
    ]);
  });

  it("logs a refused origin with the origin it named, and no other 403", async () => {
    const foreign = await request
      .post("/api/auth/login")
      .set("Origin", "https://evil.example")
      .send({ username: "a", password: "b" });
    const banned = await createUser();
    const notStaff = await request
      .post("/api/profile/ban")
      .set("Cookie", fixtures.basic.cookie)
      .send({ bannedUser: banned.username, reason: "x", unban: false });

    expect(foreign.status).toBe(403);
    expect(notStaff.status).toBe(403);
    expect(eventsNamed("origin_rejected")).toEqual([
      expect.objectContaining({
        reqId: foreign.headers["x-request-id"],
        origin: "https://evil.example",
        status: 403
      })
    ]);
  });

  it("logs a 429 with its path", async () => {
    const send = () =>
      request
        .post("/api/auth/forgotpassword")
        .send({ email: "a@example.test" });
    for (let i = 0; i < 3; i++) await send();

    const limited = await send();

    expect(limited.status).toBe(429);
    expect(eventsNamed("rate_limited")).toEqual([
      expect.objectContaining({
        reqId: limited.headers["x-request-id"],
        path: "/api/auth/forgotpassword",
        status: 429
      })
    ]);
  });

  it("logs a ban once, with the actor and the target", async () => {
    const target = await createUser();

    const res = await moderate("ban", target.username);

    expect(eventsNamed("ban")).toEqual([
      expect.objectContaining({
        reqId: res.headers["x-request-id"],
        actor: "admin",
        target: target.username
      })
    ]);
  });
});

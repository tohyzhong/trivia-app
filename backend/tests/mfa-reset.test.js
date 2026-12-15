import mongoose from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetMfa, run } from "../scripts/reset-mfa.js";
import User from "../models/User.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

describe("resetting a staff account's second factor", () => {
  it("removes the factor, ends the account's sessions and sends it back through enrolment", async () => {
    const admin = await createUser({ role: "admin" });
    const before = await User.findById(admin.id).select("+mfa").lean();
    expect(before.mfa.enabled).toBe(true);

    expect(await resetMfa(admin.username)).toBe(true);

    const after = await User.findById(admin.id).select("+mfa").lean();
    expect(after.mfa).toBeUndefined();
    expect(after.tokenVersion).toBe(before.tokenVersion + 1);
    expect(
      (await request.get("/api/auth/verify-token").set("Cookie", admin.cookie))
        .status
    ).toBe(401);
    const login = await request
      .post("/api/auth/login")
      .send({ username: admin.username, password: admin.password });
    expect(login.body).toEqual({ mfa: "enrol", mailSent: true });
    expect(mail.to(admin.email)).toHaveLength(1);
  });

  it("reports an unknown username and changes nothing", async () => {
    const admin = await createUser({ role: "admin" });

    expect(await resetMfa("nobody-has-this-name")).toBe(false);

    const stored = await User.findById(admin.id).select("+mfa").lean();
    expect(stored.mfa.enabled).toBe(true);
  });
});

describe("the reset command", () => {
  const env = { CONNECTION_STRING: "mongodb://h/", NODE_ENV: "x" };
  let connect, disconnect, log;

  // The suite's own connection stays open: the command's connect and disconnect are only recorded.
  beforeEach(() => {
    connect = vi.spyOn(mongoose, "connect").mockResolvedValue();
    disconnect = vi.spyOn(mongoose, "disconnect").mockResolvedValue();
    log = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resets the named account only and says so", async () => {
    const admin = await createUser({ role: "admin" });
    const other = await createUser({ role: "admin" });
    const before = await User.findById(admin.id).lean();

    await run(admin.username, env);

    const after = await User.findById(admin.id).select("+mfa").lean();
    expect(after.mfa).toBeUndefined();
    expect(after.tokenVersion).toBe(before.tokenVersion + 1);
    const untouched = await User.findById(other.id).select("+mfa").lean();
    expect(untouched.mfa.enabled).toBe(true);
    expect(log.mock.calls).toEqual([
      [`Second factor reset for ${admin.username}.`]
    ]);
    expect(connect.mock.calls[0][0]).toBe("mongodb://h/x");
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("fails on an unknown username without reporting a reset", async () => {
    await expect(run("nobody-has-this-name", env)).rejects.toThrow(
      "No account has that username."
    );

    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it("asks for a username before it connects", async () => {
    await expect(run(undefined, env)).rejects.toThrow("Usage:");

    expect(connect).not.toHaveBeenCalled();
  });
});

import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { securityEvents } from "../utils/logger.js";

afterEach(() => {
  vi.restoreAllMocks();
});

// The names of the security events logged for one finished request.
function eventsFor(method, originalUrl, statusCode) {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const res = Object.assign(new EventEmitter(), { statusCode });
  const req = {
    method,
    originalUrl,
    ip: "203.0.113.7",
    id: "req-1",
    body: { username: "someone" },
    get: () => "https://elsewhere.example"
  };
  securityEvents(req, res, () => {});
  res.emit("finish");
  return info.mock.calls.map(([line]) => JSON.parse(line).event);
}

describe("which finished requests are security events", () => {
  it.each([
    ["GET", "/api/profile/manage/someone", 403, []],
    ["HEAD", "/api/profile/manage/someone", 403, []],
    ["OPTIONS", "/api/profile/manage/someone", 403, []],
    ["POST", "/api/profile/ban", 403, ["origin_rejected"]],
    ["POST", "/api/auth/login", 200, ["login_success"]],
    ["POST", "/api/auth/login", 400, []],
    ["POST", "/api/auth/login", 401, ["login_failure"]],
    ["POST", "/api/auth/resetpassword", 200, ["password_reset"]],
    ["POST", "/api/auth/resetpassword", 400, []]
  ])("%s %s answered %i logs %j", (method, url, status, expected) => {
    expect(eventsFor(method, url, status)).toEqual(expected);
  });
});

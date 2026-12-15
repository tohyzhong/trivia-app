import { describe, expect, it, vi } from "vitest";
import { requireVerified } from "../routes/authMiddleware.js";

// Runs the guard on a request and reports what it did.
function runGuard(req) {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  const next = vi.fn();
  requireVerified(req, res, next);
  return { res, next };
}

describe("requireVerified", () => {
  it("passes an account whose email is confirmed", () => {
    const { res, next } = runGuard({ user: { verified: true } });

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([
    ["an unconfirmed account", { user: { verified: false } }],
    ["an account with no verified flag", { user: {} }],
    ["a request with no user at all", {}]
  ])("answers 403 to %s", (_name, req) => {
    const { res, next } = runGuard(req);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      message: "Verify your email address first."
    });
  });
});

import { describe, expect, it, vi } from "vitest";
import { requireNotGameBanned } from "../routes/authMiddleware.js";

describe("requireNotGameBanned", () => {
  it("passes a request that carries no user on to the next handler", () => {
    const next = vi.fn();

    requireNotGameBanned({}, {}, next);

    expect(next).toHaveBeenCalledOnce();
  });
});

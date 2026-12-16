import { describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";

describe("API response headers", () => {
  // An anonymous GET is answered by the session guard: the headers belong to every reply, not only successes.
  const get = () => request.get("/api/profile/anyone");

  it("never names the framework", async () => {
    const res = await get();
    expect(res.headers).not.toHaveProperty("x-powered-by");
  });

  it("forbids framing and any content load from API replies", async () => {
    const { headers } = await get();
    expect(headers["content-security-policy"]).toBe(
      "default-src 'none';frame-ancestors 'none'"
    );
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["cross-origin-resource-policy"]).toBe("same-site");
    expect(headers["strict-transport-security"]).toMatch(/^max-age=\d+/);
  });

  it("keeps replies out of shared caches and sends no validator for private JSON", async () => {
    const { headers } = await get();
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers).not.toHaveProperty("etag");
  });

  it("still lets the allowed frontend read a credentialed reply", async () => {
    const res = await get().set("Origin", "http://localhost:5173");
    expect(res.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173"
    );
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });
});

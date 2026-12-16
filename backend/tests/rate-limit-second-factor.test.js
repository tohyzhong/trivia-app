import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";

beforeEach(() => {
  delete process.env.RATE_LIMIT_FACTOR;
});

describe("the second-factor allowance", () => {
  it("makes an address that is over it wait 15 minutes", async () => {
    const confirm = () => request.post("/api/mfa/enrol/confirm").send({});
    for (let attempt = 1; attempt <= 20; attempt++)
      expect((await confirm()).status).not.toBe(429);

    const res = await confirm();

    expect(res.status).toBe(429);
    const wait = Number(res.headers["retry-after"]);
    expect(wait).toBeGreaterThan(14 * 60);
    expect(wait).toBeLessThanOrEqual(15 * 60);
  });
});

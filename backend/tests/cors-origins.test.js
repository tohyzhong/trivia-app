import { describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";

describe("the origins the API answers", () => {
  it("answers the scheduler service's origin with its own origin, and a stranger's with none", async () => {
    const cron = "https://console.cron-job.org";

    const allowed = await request.get("/api/auth/ping").set("Origin", cron);
    const stranger = await request
      .get("/api/auth/ping")
      .set("Origin", "https://evil.example");

    expect(allowed.headers["access-control-allow-origin"]).toBe(cron);
    expect(stranger.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

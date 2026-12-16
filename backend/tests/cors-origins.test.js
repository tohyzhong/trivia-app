import { describe, expect, it } from "vitest";
import { request } from "./helpers/testApp.js";

describe("the origins the API answers", () => {
  it("answers the frontend's origin with its own origin, and the scheduler service's or a stranger's with none", async () => {
    const frontend = new URL(process.env.FRONTEND_URL).origin;
    const ping = (origin) =>
      request.get("/api/auth/ping").set("Origin", origin);

    const own = await ping(frontend);
    const scheduler = await ping("https://console.cron-job.org");
    const stranger = await ping("https://evil.example");

    expect(own.headers["access-control-allow-origin"]).toBe(frontend);
    expect(scheduler.headers["access-control-allow-origin"]).toBeUndefined();
    expect(stranger.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

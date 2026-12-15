import { afterEach, describe, expect, it, vi } from "vitest";

const frontendUrl = process.env.FRONTEND_URL;

afterEach(() => {
  process.env.FRONTEND_URL = frontendUrl;
  vi.resetModules();
});

async function originsFor(url) {
  process.env.FRONTEND_URL = url;
  vi.resetModules();
  return (await import("../utils/origin.js")).ALLOWED_ORIGINS;
}

describe("allowed origins", () => {
  it.each(["https://app.example", "https://app.example/"])(
    "match the frontend origin when FRONTEND_URL is %s",
    async (url) => {
      expect((await originsFor(url)).has("https://app.example")).toBe(true);
    }
  );

  it('never allows the "null" origin a URL without a scheme parses to', async () => {
    expect((await originsFor("localhost:5173")).has("null")).toBe(false);
  });

  it("does not allow localhost unless FRONTEND_URL names it", async () => {
    expect(
      (await originsFor("https://app.example")).has("http://localhost:5173")
    ).toBe(false);
  });
});

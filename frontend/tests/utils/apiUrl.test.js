import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the API address", () => {
  it("is the configured server address", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    vi.resetModules();

    const { API_URL } = await import("../../src/utils/api.ts");

    expect(API_URL).toBe("https://api.example.test");
  });

  it.each([
    ["unset", undefined],
    ["empty", ""]
  ])(
    "stops the app at start-up when it is %s, instead of calling undefined/api/...",
    async (_, value) => {
      vi.stubEnv("VITE_API_URL", value);
      vi.resetModules();

      await expect(import("../../src/utils/api.ts")).rejects.toThrow(
        /VITE_API_URL/
      );
    }
  );
});

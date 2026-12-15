import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadStore = async () => {
  vi.resetModules();
  return (await import("../../src/redux/store.tsx")).default;
};

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
});

describe("store start-up with stored text that is valid JSON but not an object", () => {
  it.each([
    ["a JSON string", '"abc"'],
    ["a list of strings", '["a","b"]']
  ])(
    "starts with the defaults only when the stored value is %s",
    async (_, stored) => {
      localStorage.setItem("user", stored);
      localStorage.setItem("soundSettings", stored);

      const { user, soundSettings } = (await loadStore()).getState();

      expect(Object.keys(user)).not.toContain("0");
      expect(Object.keys(soundSettings)).not.toContain("0");
      expect(user.isAuthenticated).toBe(false);
      expect(soundSettings.overallSound).toBe(100);
    }
  );
});

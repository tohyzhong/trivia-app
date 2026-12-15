import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadStore = async () => {
  vi.resetModules();
  return (await import("../../src/redux/store.tsx")).default;
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("store start-up with stored state", () => {
  it.each([["{bad"], ["null"], ["42"], ["[]"]])(
    "starts signed out when the stored user is %s",
    async (stored) => {
      localStorage.setItem("user", stored);

      const store = await loadStore();

      expect(store.getState().user.isAuthenticated).toBe(false);
    }
  );

  it("starts with default sound settings when the stored ones are corrupt", async () => {
    localStorage.setItem("soundSettings", "{bad");

    const store = await loadStore();

    expect(store.getState().soundSettings.overallSound).toBe(100);
  });

  it("fills the settings a partial stored object lacks from the defaults", async () => {
    localStorage.setItem("soundSettings", JSON.stringify({ overallSound: 40 }));
    localStorage.setItem("user", JSON.stringify({ username: "player1" }));

    const store = await loadStore();

    expect(store.getState().soundSettings).toMatchObject({
      overallSound: 40,
      bgmVolume: 100,
      sfxVolume: 100,
      profanityEnabled: false
    });
    expect(store.getState().user).toMatchObject({
      username: "player1",
      isAuthenticated: false
    });
  });

  it("restores a valid stored user", async () => {
    localStorage.setItem(
      "user",
      JSON.stringify({ username: "player1", isAuthenticated: true })
    );

    const store = await loadStore();

    expect(store.getState().user.username).toBe("player1");
  });

  it("keeps working when the browser refuses to store", async () => {
    const store = await loadStore();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(() =>
      store.dispatch({
        type: "error/setError",
        payload: { errorMessage: "x", success: false }
      })
    ).not.toThrow();
    expect(store.getState().error.errorMessage).toBe("x");
  });
});

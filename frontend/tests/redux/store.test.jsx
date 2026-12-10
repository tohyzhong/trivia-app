import { beforeEach, describe, expect, it, vi } from "vitest";

// The store reads localStorage once at import, so every test imports a fresh copy.
const loadStore = async () =>
  (await import("../../src/redux/store.tsx")).default;

describe("store persistence", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it("starts a first-time visitor logged out with sound at full volume", async () => {
    const { user, soundSettings } = (await loadStore()).getState();

    expect(user.isAuthenticated).toBe(false);
    expect(user.verified).toBe(false);
    expect(soundSettings).toEqual({
      overallSound: 100,
      bgmVolume: 100,
      sfxVolume: 100,
      profanityEnabled: false
    });
  });

  it("restores the saved user and sound settings after a reload", async () => {
    const savedUser = {
      username: "alice",
      email: "alice@example.test",
      verified: true,
      chatBan: false,
      gameBan: false,
      isAuthenticated: true,
      role: "admin"
    };
    const savedSound = {
      overallSound: 30,
      bgmVolume: 40,
      sfxVolume: 50,
      profanityEnabled: true
    };
    localStorage.setItem("user", JSON.stringify(savedUser));
    localStorage.setItem("soundSettings", JSON.stringify(savedSound));

    const { user, soundSettings } = (await loadStore()).getState();

    expect(user).toEqual(savedUser);
    expect(soundSettings).toEqual(savedSound);
  });
});

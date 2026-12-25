// A profile's progress against a stand-in server, shared by its tests.
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { mockProfileData, renderWithRoute } from "./profileHarness";

// What the server answers: the profile, and the prestige when one is asked for.
export const server = {};

export const reply = (status, body) => ({
  ok: status < 300,
  status,
  json: async () => body,
  clone: () => ({ text: async () => JSON.stringify(body) })
});

export const next = (number, level, xpMultiplier, levelAfter) => ({
  number,
  level,
  coins: 500,
  xpMultiplier,
  levelAfter
});
// What the server says of the ladder, by the prestiges taken.
export const LADDER = {
  0: { xpMultiplier: 1, nextPrestige: next(1, 50, 1.5, 65) },
  1: { xpMultiplier: 1.5, nextPrestige: next(2, 65, 2, 80) },
  3: { xpMultiplier: 2.5, nextPrestige: next(4, 95, 3, 110) },
  9: { xpMultiplier: 5.5, nextPrestige: next(10, 185, 6, null) },
  10: { xpMultiplier: 6, nextPrestige: null }
};

export const open = async (progress, { viewer = "testuser" } = {}) => {
  server.profile = {
    ...mockProfileData,
    level: 1,
    xp: 0,
    xpToNext: 100,
    prestige: 0,
    equipped: {},
    ...LADDER[progress.prestige ?? 0],
    ...progress
  };
  store.dispatch(setUser({ username: viewer, verified: true, role: "user" }));
  renderWithRoute("/profile/testuser");
  return screen.findByRole("region", { name: "Progress" });
};

export const prestiges = () =>
  fetch.mock.calls.filter(([url]) => url.endsWith("/api/profile/prestige"));
export const reads = () =>
  fetch.mock.calls.filter(([url]) => url.endsWith("/api/profile/testuser"));
export const press = (name) =>
  fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  server.prestige = undefined;
  server.after = undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      if (url.endsWith("/api/shop/cosmetics"))
        return reply(200, {
          items: [],
          owned: [],
          equipped: {},
          currency: 0
        });
      if (!url.endsWith("/api/profile/prestige"))
        return reply(200, server.profile);
      server.profile = { ...server.profile, ...server.after };
      return server.prestige;
    })
  );
  store.dispatch({ type: "error/clearError" });
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

afterEach(() => vi.unstubAllGlobals());

// From 1,250 XP left: 100 + 125 + ... + 250 = 1,225 climb to level 8, at 7 x 25 coins on the 500.
export const ready = { level: 65, xp: 1250, xpToNext: 1700, prestige: 1 };
export const taken = {
  level: 8,
  xp: 25,
  xpToNext: 275,
  prestige: 2,
  currency: 1575,
  coins: 675,
  unlocks: ["prestige-2", "level-5"]
};

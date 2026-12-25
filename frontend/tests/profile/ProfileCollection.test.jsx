import "@testing-library/jest-dom";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { mockProfileData, renderWithRoute } from "./profileHarness";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const item = (id, kind, source, price = null) => ({
  id,
  kind,
  tier: source === "bought" ? "rare" : null,
  source,
  price
});
const ITEMS = [
  item("doomscroll-ring", "frame", "bought", 200),
  item("rizz-glow", "frame", "bought", 600),
  item("gigachad-gold", "frame", "bought", 1500),
  item("level-50", "frame", "level"),
  item("prestige-1", "frame", "prestige"),
  item("prestige-2", "frame", "prestige"),
  item("lowkey-lime", "colour", "bought", 200),
  item("level-5", "title", "level")
];

// What the server holds for the account.
const server = {};

const reply = (body, status = 200) => ({
  ok: status < 300,
  status,
  json: async () => body,
  clone: () => ({ text: async () => JSON.stringify(body) })
});

const serve = async (url, options = {}) => {
  const body = options.body ? JSON.parse(options.body) : undefined;
  server.requests.push([url.replace(/^.*\/api/, "/api"), body]);
  if (url.endsWith("/api/shop/equip-cosmetic")) {
    server.equipped = { ...server.equipped, [body.kind]: body.id };
    return reply({ equipped: server.equipped });
  }
  if (url.endsWith("/api/shop/cosmetics"))
    return reply({
      items: ITEMS,
      owned: server.owned,
      equipped: server.equipped,
      currency: 1234
    });
  return reply({
    ...mockProfileData,
    level: 37,
    xp: 0,
    xpToNext: 1000,
    prestige: 1,
    xpMultiplier: 1.5,
    nextPrestige: null,
    equipped: server.equipped
  });
};

const open = async ({ viewer = "testuser" } = {}) => {
  store.dispatch(setUser({ username: viewer, verified: true, role: "user" }));
  renderWithRoute("/profile/testuser");
  await screen.findByRole("region", { name: "Progress" });
};

const collection = () =>
  screen.findByRole("region", { name: "Collection" }).then(async (region) => {
    await within(region).findByRole("tablist", { name: "Collection" });
    return region;
  });
const tile = (name) =>
  screen.getByText(name, { selector: ".cosmetic-tile-name" }).closest("li");
const press = (name) => fireEvent.click(screen.getByRole("button", { name }));
const equips = () =>
  server.requests
    .filter(([url]) => url.endsWith("equip-cosmetic"))
    .map(([, body]) => body);
const header = () => screen.getByRole("region", { name: "Progress" });

beforeEach(() => {
  server.requests = [];
  server.owned = ["doomscroll-ring", "rizz-glow", "prestige-1"];
  server.equipped = { frame: "doomscroll-ring", colour: null, title: null };
  vi.stubGlobal("fetch", vi.fn(serve));
});

afterEach(() => vi.unstubAllGlobals());

describe("the collection on a profile", () => {
  it("lists every frame with what can be done with it", async () => {
    await open();
    await collection();

    expect(screen.getByText("3 of 6 frames owned")).toBeInTheDocument();
    const states = [
      ["Doomscroll Ring", "✓ Equipped", "Unequip Doomscroll Ring"],
      ["Rizz Glow", "Owned", "Equip Rizz Glow"],
      ["Ring of Rizz", "Owned · Prestige 1", "Equip Ring of Rizz"],
      ["Gigachad Gold", "1,500", "Open Shop Gigachad Gold"]
    ];
    for (const [name, status, action] of states) {
      const card = within(tile(name));
      expect(card.getByText(status)).toBeInTheDocument();
      expect(card.getByRole("button", { name: action })).toBeInTheDocument();
    }
    // 50 - 37 levels.
    expect(
      within(tile("Fifty Halo")).getByText("13 levels to go")
    ).toBeInTheDocument();
    expect(
      within(tile("Double Rizz")).getByText("Prestige 2")
    ).toBeInTheDocument();
    expect(
      within(tile("Double Rizz")).getByText("Prestige to unlock")
    ).toBeInTheDocument();
  });

  it("has a tab for each kind", async () => {
    await open();
    await collection();

    fireEvent.click(screen.getByRole("tab", { name: "Auras" }));
    expect(screen.getByText("0 of 1 auras owned")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Titles" }));
    expect(screen.getByText("0 of 1 titles owned")).toBeInTheDocument();
  });

  // Fetched with the profile, so a level reward shows on the first visit after its match.
  it("shows a level item as one to wear once the server has granted it", async () => {
    server.owned = [...server.owned, "level-50"];

    await open();
    await collection();

    expect(
      within(tile("Fifty Halo")).getByRole("button", {
        name: "Equip Fifty Halo"
      })
    ).toBeInTheDocument();
  });

  it("puts on an earned frame, then a bought one, then the earned one again, and the header follows", async () => {
    await open();
    await collection();
    const worn = (name) =>
      waitFor(() =>
        expect(
          within(header()).getByRole("img", {
            name: new RegExp(`^${name} frame`)
          })
        ).toBeInTheDocument()
      );

    press("Equip Ring of Rizz");
    await worn("Ring of Rizz");
    press("Equip Rizz Glow");
    await worn("Rizz Glow");
    press("Equip Ring of Rizz");
    await worn("Ring of Rizz");

    expect(equips()).toEqual([
      { kind: "frame", id: "prestige-1" },
      { kind: "frame", id: "rizz-glow" },
      { kind: "frame", id: "prestige-1" }
    ]);
  });

  it("opens the Shop on its cosmetics in one step, with the player's coins", async () => {
    await open();
    await collection();

    press("Shop");

    const shop = within(await screen.findByRole("dialog", { name: "Shop" }));
    expect(shop.getByRole("tab", { name: "Cosmetics" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(await shop.findByText("1,234")).toBeInTheDocument();
  });

  it("is on nobody else's profile", async () => {
    await open({ viewer: "someoneelse" });

    expect(
      screen.queryByRole("region", { name: "Collection" })
    ).not.toBeInTheDocument();
    expect(
      server.requests.filter(([url]) => url.endsWith("/api/shop/cosmetics"))
    ).toHaveLength(0);
  });
});

describe("asking to wear something", () => {
  const equipButton = () =>
    screen.getByRole("button", { name: "Equip Rizz Glow" });

  it("says it is loading until the wardrobe arrives", async () => {
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, options) => {
        if (url.endsWith("/api/shop/cosmetics")) await gate;
        return serve(url, options);
      })
    );
    await open();
    const loading = () => screen.queryByText("Loading your collection\u2026");

    expect(loading()).toBeInTheDocument();
    release();
    await collection();
    expect(loading()).not.toBeInTheDocument();
  });

  it("leaves a refused item as owned, and claims nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, options) =>
        url.endsWith("equip-cosmetic")
          ? reply({ message: "Not owned." }, 409)
          : serve(url, options)
      )
    );
    await open();
    await collection();

    fireEvent.click(equipButton());

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Not owned.")
    );
    expect(within(tile("Rizz Glow")).getByText("Owned")).toBeInTheDocument();
    expect(screen.queryByText("Rizz Glow equipped")).not.toBeInTheDocument();
  });

  it("sends one request for two presses", async () => {
    await open();
    await collection();
    const button = equipButton();

    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByRole("button", { name: "Unequip Rizz Glow" });

    expect(equips()).toHaveLength(1);
  });

  // A native button: the browser turns Enter and Space into the press.
  it("is a button the keyboard reaches and can press", async () => {
    await open();
    await collection();
    const button = equipButton();

    button.focus();

    expect(button).toHaveFocus();
    expect(button.tagName).toBe("BUTTON");
    expect(button).not.toBeDisabled();
    expect(button).not.toHaveAttribute("tabindex", "-1");
  });
});

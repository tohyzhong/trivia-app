// The Shop against a stand-in server, shared by the Shop's test files.
import React from "react";
import { vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import Shop from "../../src/components/game/subcomponents/Shop.tsx";
import store from "../../src/redux/store";
import { setLobby } from "../../src/redux/lobbySlice";
import { clearError } from "../../src/redux/errorSlice";

const item = (id, kind, tier, price, source = "bought") => ({
  id,
  kind,
  tier,
  source,
  price
});
const byLevel = (id, kind) => item(id, kind, null, null, "level");

export const ITEMS = [
  item("doomscroll-ring", "frame", "common", 200),
  item("lowkey-lime", "colour", "common", 200),
  item("npc", "title", "common", 200),
  item("gigachad-gold", "frame", "rare", 1500),
  item("brainrot-flame", "frame", "legendary", 4500),
  byLevel("level-5", "title"),
  byLevel("level-30", "title"),
  item("prestige-1", "frame", null, null, "prestige")
];

/** What the server holds: the screen's balance may be behind it. */
export const server = {};

export const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body
});

/** The three cosmetics routes and the profile: they keep what was bought and worn. */
export const serve = async (url, options = {}) => {
  const body = options.body ? JSON.parse(options.body) : undefined;
  server.requests.push([url.replace(/^.*\/api/, "/api"), body]);
  const { wardrobe } = server;
  if (url.endsWith("/api/shop/buy-cosmetic")) {
    wardrobe.owned = [...wardrobe.owned, body.id];
    server.balance = 450;
    return reply({ currency: server.balance, owned: wardrobe.owned });
  }
  if (url.endsWith("/api/shop/equip-cosmetic")) {
    wardrobe.equipped = { ...wardrobe.equipped, [body.kind]: body.id };
    return reply({ equipped: wardrobe.equipped });
  }
  if (url.endsWith("/api/shop/cosmetics"))
    return reply({ items: ITEMS, ...wardrobe, currency: server.balance });
  return reply(server.profile);
};

export const coins = (currency) =>
  store.dispatch(
    setLobby({
      lobbyId: "abc123",
      status: "waiting",
      currency,
      powerups: { hintBoosts: 0, addTimes: 0, doublePoints: 0 }
    })
  );

export const resetShop = () => {
  sessionStorage.clear();
  server.requests = [];
  server.balance = 650;
  server.profile = { level: 25, prestige: 0, profilePicture: "" };
  server.wardrobe = {
    owned: ["doomscroll-ring", "npc", "level-5"],
    equipped: { frame: "doomscroll-ring", colour: null, title: null }
  };
  global.fetch = vi.fn(serve);
  store.dispatch(clearError());
  coins(server.balance);
};

export const openShop = (onClose = () => {}) =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Shop onClose={onClose} />
      </MemoryRouter>
    </Provider>
  );

export const tab = (name) => screen.getByRole("tab", { name });

export const openCosmetics = async () => {
  const view = openShop();
  fireEvent.click(tab("Cosmetics"));
  await screen.findByRole("heading", { name: "Common" });
  return view;
};

export const button = (name) => screen.getByRole("button", { name });

export const tile = (name) => button(`Preview ${name}`).closest("li");

export const posted = (path) =>
  server.requests.filter(([url]) => url.endsWith(path));

/** Holds back the replies to requests ending in `path` until the returned function is called. */
export const holdBack = (path) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  global.fetch = vi.fn(async (url, options) => {
    const answer = await serve(url, options);
    if (url.endsWith(path)) await gate;
    return answer;
  });
  return () => release();
};

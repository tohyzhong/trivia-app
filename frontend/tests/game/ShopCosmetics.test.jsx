import "@testing-library/jest-dom";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, it, vi, beforeEach, afterEach, expect } from "vitest";
import store from "../../src/redux/store";
import {
  openCosmetics,
  openShop,
  posted,
  reply,
  resetShop,
  serve,
  server,
  tab,
  tile
} from "./shopHarness";

beforeEach(resetShop);
afterEach(() => vi.restoreAllMocks());

describe("the Shop's cosmetics tab", () => {
  it("lists what is for sale by tier with its price, then what levels give", async () => {
    await openCosmetics();

    const headings = screen
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual([
      "Common",
      "Rare",
      "Legendary",
      "Earned by level"
    ]);
    for (const price of ["200 each", "1,500 each", "4,500 each"])
      expect(screen.getByText(price)).toBeInTheDocument();
    expect(screen.getByText("Not for sale")).toBeInTheDocument();
    // prestige frames are not sold or listed here
    expect(screen.queryByText("Ring of Rizz")).not.toBeInTheDocument();
  });

  it("says of each item what can be done with it", async () => {
    await openCosmetics();

    const states = [
      ["Doomscroll Ring", "✓ Equipped", "Unequip Doomscroll Ring"],
      ["Lowkey Lime", "200", "Buy Lowkey Lime"],
      ["NPC", "Owned", "Equip NPC"],
      ["Gigachad Gold", "850 coins missing", "Top up for Gigachad Gold"],
      ["Brainrot Flame", "3,850 coins missing", "Top up for Brainrot Flame"],
      ["Fresh Spawn", "Owned · Level 5", "Equip Fresh Spawn"]
    ];
    for (const [name, status, action] of states) {
      const card = within(tile(name));
      expect(card.getByText(status)).toBeInTheDocument();
      expect(card.getByRole("button", { name: action })).toBeInTheDocument();
    }
    const locked = within(tile("Grind Mode"));
    expect(locked.getByText("Level 30")).toBeInTheDocument();
    expect(locked.getByText("5 levels to go")).toBeInTheDocument();
    expect(locked.getAllByRole("button")).toHaveLength(1);
  });

  it("counts one missing coin and leads to the coin top-up", async () => {
    server.balance = 4499;
    await openCosmetics();

    const card = within(tile("Brainrot Flame"));
    expect(card.getByText("1 coin missing")).toBeInTheDocument();
    fireEvent.click(
      card.getByRole("button", { name: "Top up for Brainrot Flame" })
    );

    expect(screen.getByRole("heading", { name: "Top Up" })).toBeInTheDocument();
    expect(posted("create-checkout-session")).toEqual([]);
  });

  it("buys once however fast the button is pressed, and shows the new balance", async () => {
    await openCosmetics();
    const button = screen.getByRole("button", { name: "Buy Lowkey Lime" });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(
      await screen.findByRole("button", { name: "Equip Lowkey Lime" })
    ).toBeInTheDocument();
    expect(posted("buy-cosmetic")).toEqual([
      ["/api/shop/buy-cosmetic", { id: "lowkey-lime" }]
    ]);
    expect(store.getState().lobby.currency).toBe(450);
  });

  it("says why a purchase was refused and reads the list again", async () => {
    await openCosmetics();
    server.wardrobe.owned = [...server.wardrobe.owned, "lowkey-lime"];
    global.fetch = vi.fn(async (url, options) =>
      url.endsWith("buy-cosmetic")
        ? reply({ message: "Already owned." }, 409)
        : serve(url, options)
    );

    fireEvent.click(screen.getByRole("button", { name: "Buy Lowkey Lime" }));

    expect(
      await screen.findByRole("button", { name: "Equip Lowkey Lime" })
    ).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBe("Already owned.");
    expect(store.getState().lobby.currency).toBe(650);
  });

  it("equips an owned item and takes it off again", async () => {
    await openCosmetics();

    fireEvent.click(screen.getByRole("button", { name: "Equip NPC" }));
    fireEvent.click(await screen.findByRole("button", { name: "Unequip NPC" }));
    await screen.findByRole("button", { name: "Equip NPC" });

    expect(posted("equip-cosmetic").map(([, body]) => body)).toEqual([
      { kind: "title", id: "npc" },
      { kind: "title", id: null }
    ]);
  });

  it("draws each item, and the chosen one large, with the shared cosmetics", async () => {
    await openCosmetics();

    // a frame on an avatar, an aura on a name, a title on its plate
    const card = (name) => within(tile(name));
    expect(
      card("Gigachad Gold").getByRole("img", { name: "Gigachad Gold frame" })
    ).toBeInTheDocument();
    expect(card("Lowkey Lime").getByText("You")).toBeInTheDocument();
    expect(card("NPC").getAllByText("NPC")).toHaveLength(2);

    fireEvent.click(
      screen.getByRole("button", { name: "Preview Gigachad Gold" })
    );

    const preview = screen.getByRole("region", { name: "Preview" });
    expect(
      within(preview).getByRole("img", { name: "Gigachad Gold frame" })
    ).toBeInTheDocument();
    expect(card("Gigachad Gold").getByText("✓ Previewing")).toBeInTheDocument();
  });

  it("shows why the server refused, and offers another try", async () => {
    global.fetch = vi.fn(async (url) =>
      url.endsWith("/api/shop/cosmetics")
        ? reply({ message: "Verify your email address first." }, 403)
        : reply({ level: 1, prestige: 0 })
    );
    openShop();

    fireEvent.click(tab("Cosmetics"));

    expect(
      await screen.findByText("Verify your email address first.")
    ).toBeInTheDocument();
    global.fetch = vi.fn(serve);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Common" })
      ).toBeInTheDocument()
    );
  });
});

describe("the balance on screen", () => {
  it("shows the server's balance, not the one the screen was left with", async () => {
    server.balance = 90;
    await openCosmetics();

    expect(store.getState().lobby.currency).toBe(90);
    expect(
      within(tile("Lowkey Lime")).getByText("110 coins missing")
    ).toBeInTheDocument();
  });

  /** Fails the next buy the given way, after the server has done what `meanwhile` does. */
  const failBuy = (answer, meanwhile) => {
    global.fetch = vi.fn(async (url, options) => {
      if (!url.endsWith("buy-cosmetic")) return serve(url, options);
      meanwhile();
      return answer();
    });
  };

  it.each([
    ["owned already", 409, { message: "Already owned." }],
    ["short of coins", 400, { message: "Not enough coins.", missing: 110 }]
  ])(
    "brings the balance in step after a purchase refused as %s",
    async (_, status, body) => {
      await openCosmetics();
      failBuy(
        () => reply(body, status),
        () => (server.balance = 90)
      );

      fireEvent.click(screen.getByRole("button", { name: "Buy Lowkey Lime" }));

      await waitFor(() => expect(store.getState().lobby.currency).toBe(90));
      expect(store.getState().error.errorMessage).toBe(body.message);
      expect(
        screen.getByRole("button", { name: "Top up for Lowkey Lime" })
      ).toBeInTheDocument();
    }
  );

  it("shows a purchase whose reply was lost as made, and offers no second one", async () => {
    await openCosmetics();
    failBuy(
      () => Promise.reject(new DOMException("timed out", "TimeoutError")),
      () => {
        server.wardrobe.owned = [...server.wardrobe.owned, "lowkey-lime"];
        server.balance = 450;
      }
    );

    fireEvent.click(screen.getByRole("button", { name: "Buy Lowkey Lime" }));

    expect(
      await screen.findByRole("button", { name: "Equip Lowkey Lime" })
    ).toBeInTheDocument();
    expect(store.getState().lobby.currency).toBe(450);
    expect(
      screen.queryByRole("button", { name: "Buy Lowkey Lime" })
    ).not.toBeInTheDocument();
  });
});

import "@testing-library/jest-dom";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import {
  button,
  holdBack,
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

describe("the Shop as a dialog", () => {
  it("opens as a modal dialog named Shop, and closes itself when it goes", () => {
    const shown = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    const closed = vi.spyOn(HTMLDialogElement.prototype, "close");

    const { unmount } = openShop();

    expect(screen.getByRole("dialog", { name: "Shop" })).toBeInTheDocument();
    expect(shown).toHaveBeenCalledOnce();
    unmount();
    expect(closed).toHaveBeenCalledOnce();
  });

  it("asks to be closed on Escape, which the browser sends as cancel", () => {
    const onClose = vi.fn();
    openShop(onClose);
    const escape = new Event("cancel", { cancelable: true });

    fireEvent(screen.getByRole("dialog"), escape);

    expect(onClose).toHaveBeenCalledOnce();
    expect(escape.defaultPrevented).toBe(true);
  });

  // The page's message lies under a modal dialog, where nobody sees or hears it.
  it("shows the reason for a refusal inside itself", async () => {
    await openCosmetics();
    global.fetch = vi.fn(async (url, options) =>
      url.endsWith("buy-cosmetic")
        ? reply({ message: "Already owned." }, 409)
        : serve(url, options)
    );

    fireEvent.click(button("Buy Lowkey Lime"));

    const dialog = screen.getByRole("dialog", { name: "Shop" });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Already owned."
    );
  });

  it("prints the balance as the tiles print prices", () => {
    store.dispatch({ type: "lobby/setCurrency", payload: 12000 });

    openShop();

    expect(screen.getByText("12,000")).toBeInTheDocument();
  });
});

describe("the Shop's tabs", () => {
  const selected = () => screen.getByRole("tab", { selected: true });
  const press = (key, held = {}) =>
    fireEvent.keyDown(selected(), { key, ...held });

  it("are a tab list whose panel is the chosen section", () => {
    openShop();

    expect(
      screen.getByRole("tablist", { name: "Shop sections" })
    ).toContainElement(tab("Coins"));
    expect(selected()).toHaveTextContent("Power-ups");
    fireEvent.click(tab("Coins"));
    expect(selected()).toHaveTextContent("Coins");
    expect(screen.getByRole("tabpanel", { name: "Coins" })).toContainElement(
      screen.getByRole("heading", { name: "Top Up" })
    );
    expect(tab("Power-ups")).toHaveAttribute("tabindex", "-1");
  });

  it.each([
    ["ArrowRight", "Cosmetics"],
    ["ArrowLeft", "Coins"],
    ["End", "Coins"]
  ])("move on %s from the first to %s, with the keyboard", (key, name) => {
    openShop();
    tab("Power-ups").focus();

    press(key);

    expect(selected()).toHaveTextContent(name);
    expect(selected()).toHaveFocus();
  });

  it("wrap past the last and go back to the first on Home", () => {
    openShop();
    fireEvent.click(tab("Coins"));

    press("ArrowRight");
    expect(selected()).toHaveTextContent("Power-ups");
    fireEvent.click(tab("Coins"));
    press("Home");
    expect(selected()).toHaveTextContent("Power-ups");
  });

  it.each(["altKey", "ctrlKey", "metaKey", "shiftKey"])(
    "leave a key pressed with %s to the browser",
    (modifier) => {
      openShop();

      press("ArrowRight", { [modifier]: true });

      expect(selected()).toHaveTextContent("Power-ups");
    }
  );
});

describe("one guard for the whole Shop", () => {
  const powerUp = () => screen.getAllByRole("button", { name: /40/ })[0];

  it("sends no cosmetic purchase while a power-up is being bought", async () => {
    await openCosmetics();
    fireEvent.click(tab("Power-ups"));
    const release = holdBack("buy-powerup");
    fireEvent.click(powerUp());
    fireEvent.click(tab("Cosmetics"));

    const buy = button("Buy Lowkey Lime");
    fireEvent.click(buy);

    expect(buy).toHaveAttribute("aria-disabled", "true");
    expect(posted("buy-cosmetic")).toEqual([]);
    release();
    await waitFor(() => expect(buy).not.toHaveAttribute("aria-disabled"));
  });

  it("remembers a purchase in flight across a change of tab", async () => {
    await openCosmetics();
    const release = holdBack("buy-cosmetic");
    fireEvent.click(button("Buy Lowkey Lime"));

    fireEvent.click(tab("Coins"));
    fireEvent.click(tab("Cosmetics"));

    expect(button("Buy Lowkey Lime")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button("Buy Lowkey Lime"));
    expect(posted("buy-cosmetic")).toHaveLength(1);
    release();
    await screen.findByRole("button", { name: "Equip Lowkey Lime" });
  });

  it("keeps the keyboard on a button while its request runs", async () => {
    await openCosmetics();
    const release = holdBack("equip-cosmetic");
    const equip = button("Equip NPC");
    equip.focus();

    fireEvent.click(equip);

    expect(equip).toHaveAttribute("aria-disabled", "true");
    expect(equip).not.toBeDisabled();
    expect(equip).toHaveFocus();
    release();
    await waitFor(() => expect(button("Unequip NPC")).toHaveFocus());
  });
});

describe("what the cosmetics tab keeps and says", () => {
  it("asks once however often its tab is opened, and keeps the chosen item", async () => {
    await openCosmetics();
    fireEvent.click(button("Preview Gigachad Gold"));

    fireEvent.click(tab("Coins"));
    fireEvent.click(tab("Cosmetics"));

    expect(button("Preview Gigachad Gold")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(posted("/api/shop/cosmetics")).toHaveLength(1);
  });

  it("says that a reload failed, and keeps the list", async () => {
    await openCosmetics();
    global.fetch = vi.fn(async (url) =>
      url.endsWith("buy-cosmetic")
        ? reply({ message: "Already owned." }, 409)
        : reply({ message: "Server error." }, 500)
    );

    fireEvent.click(button("Buy Lowkey Lime"));

    expect(
      await screen.findByRole("button", { name: "Try again" })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Common" })).toBeInTheDocument();
    global.fetch = vi.fn(serve);
    fireEvent.click(button("Try again"));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Try again" })
      ).not.toBeInTheDocument()
    );
  });

  it("tries an item on in words that do not claim it", async () => {
    await openCosmetics();
    const preview = () => screen.getByRole("region", { name: "Preview" });

    expect(
      within(preview()).getByText("Doomscroll Ring on your profile")
    ).toBeInTheDocument();
    fireEvent.click(button("Preview Gigachad Gold"));
    expect(
      within(preview()).getByText("Preview: Gigachad Gold")
    ).toBeInTheDocument();
  });

  it.each([
    ["the level is not known", {}],
    ["the level was passed without the item", { level: 31, prestige: 0 }]
  ])("says what unlocks a locked item when %s", async (_, profile) => {
    server.profile = profile;

    await openCosmetics();

    const locked = within(tile("Grind Mode"));
    expect(await locked.findByText("Unlocks at level 30")).toBeInTheDocument();
  });

  it("announces what was put on and taken off", async () => {
    await openCosmetics();
    const said = () =>
      screen.getAllByRole("status").map((line) => line.textContent);

    fireEvent.click(button("Equip NPC"));
    await waitFor(() => expect(said()).toContain("NPC equipped"));
    fireEvent.click(button("Unequip NPC"));
    await waitFor(() => expect(said()).toContain("NPC unequipped"));
  });

  it("says why an item could not be put on, and changes nothing", async () => {
    await openCosmetics();
    global.fetch = vi.fn(async (url, options) =>
      url.endsWith("equip-cosmetic")
        ? reply({ message: "Not owned." }, 409)
        : serve(url, options)
    );

    fireEvent.click(button("Equip NPC"));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Not owned.")
    );
    expect(button("Equip NPC")).toBeInTheDocument();
    expect(screen.queryByText("NPC equipped")).not.toBeInTheDocument();
  });

  it("shows what was bought and worn again when the Shop is opened anew", async () => {
    const first = await openCosmetics();
    fireEvent.click(button("Buy Lowkey Lime"));
    fireEvent.click(
      await screen.findByRole("button", { name: "Equip Lowkey Lime" })
    );
    await screen.findByRole("button", { name: "Unequip Lowkey Lime" });
    first.unmount();

    await openCosmetics();

    expect(button("Unequip Lowkey Lime")).toBeInTheDocument();
    expect(button("Unequip Doomscroll Ring")).toBeInTheDocument();
  });

  it("sends the keyboard to the Coins tab on Top up", async () => {
    await openCosmetics();

    fireEvent.click(button("Top up for Gigachad Gold"));

    expect(tab("Coins")).toHaveFocus();
    expect(tab("Coins")).toHaveAttribute("aria-selected", "true");
  });
});

// A phone has no Escape, so the way out must not scroll away, at any width.
describe("the close button", () => {
  it("sits in a head that stays while the rest scrolls, in a window of the visible height", () => {
    openShop();

    const head = screen
      .getByRole("heading", { name: "Shop" })
      .closest(".shop-head");
    expect(head).toContainElement(button("Close shop"));
    const [everywhere] = readFileSync(
      path.join(__dirname, "../../src/styles/Shop.css"),
      "utf8"
    ).split("@media");
    expect(everywhere).toMatch(/\.shop-head \{[^}]*position: sticky/);
    expect(everywhere).toMatch(/max-height: calc\(100dvh - 48px\)/);
  });
});

describe("a power-up purchase that fails", () => {
  it.each([
    ["is refused", () => reply({ message: "Not enough currency." }, 400)],
    [
      "gets no answer in time",
      () => Promise.reject(new DOMException("timed out", "TimeoutError"))
    ]
  ])("brings the balance in step when it %s", async (_, answer) => {
    openShop();
    global.fetch = vi.fn(async (url, options) => {
      if (!url.endsWith("buy-powerup")) return serve(url, options);
      server.balance = 10;
      return answer();
    });

    fireEvent.click(screen.getAllByRole("button", { name: /40/ })[0]);

    await waitFor(() => expect(store.getState().lobby.currency).toBe(10));
  });
});

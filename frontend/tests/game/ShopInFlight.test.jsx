import "@testing-library/jest-dom";
import React from "react";
import { describe, it, vi, beforeEach, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import CurrencyBar from "../../src/components/game/subcomponents/CurrencyBar.tsx";
import store from "../../src/redux/store";
import { setLobby } from "../../src/redux/lobbySlice";

// Mock fetch
beforeEach(() => {
  sessionStorage.clear();
  vi.resetAllMocks();
  global.fetch = vi.fn();
  store.dispatch(
    setLobby({
      lobbyId: "abc123",
      status: "in-progress",
      currency: 100,
      powerups: { hintBoosts: 1, addTimes: 2, doublePoints: 3 }
    })
  );
});

const renderWithProviders = () =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/play/abc123"]}>
        <CurrencyBar />
      </MemoryRouter>
    </Provider>
  );

const openShop = async () => {
  renderWithProviders();
  fireEvent.click(screen.getByRole("button", { name: "Shop" }));
  await screen.findByRole("heading", { name: "Shop" });
};

// A request that stays pending until `finish` is called.
const pendingRequest = (body) => {
  let finish;
  global.fetch.mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve({ ok: true, json: async () => body });
    })
  );
  return () => finish();
};

describe("purchasing power-ups in the shop", () => {
  it("shows the prices in Singapore dollars", async () => {
    await openShop();
    fireEvent.click(screen.getByRole("tab", { name: "Coins" }));

    ["S$1.49", "S$4.99", "S$7.99"].forEach((price) =>
      expect(screen.getByText(price)).toBeInTheDocument()
    );
  });

  it("buys a power-up once when the button is double clicked", async () => {
    const finish = pendingRequest({
      currency: 60,
      powerups: { hintBoosts: 2, addTimes: 2, doublePoints: 3 }
    });
    await openShop();

    const hintButton = screen.getAllByRole("button", { name: /40/i })[0];
    fireEvent.click(hintButton);
    fireEvent.click(hintButton);
    finish();

    await waitFor(() => expect(store.getState().lobby.currency).toBe(60));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("lets the player buy again once the first purchase has finished", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        currency: 60,
        powerups: { hintBoosts: 2, addTimes: 2, doublePoints: 3 }
      })
    });
    await openShop();

    const hintButton = screen.getAllByRole("button", { name: /40/i })[0];
    fireEvent.click(hintButton);
    await waitFor(() =>
      expect(hintButton).not.toHaveAttribute("aria-disabled")
    );
    fireEvent.click(hintButton);

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  });
});

describe("checkout and power-up icons", () => {
  it("starts one checkout when a top-up is double clicked", async () => {
    vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
    const finish = pendingRequest({ url: "https://checkout.com" });
    await openShop();
    fireEvent.click(screen.getByRole("tab", { name: "Coins" }));

    const topUp = screen.getByText(/\$1.49/);
    fireEvent.click(topUp);
    fireEvent.click(topUp);
    finish();

    await waitFor(() => expect(window.location.assign).toHaveBeenCalled());
    expect(global.fetch).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("keeps the top-up buttons disabled once the player is sent to checkout", async () => {
    vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ url: "https://checkout.com" })
    });
    await openShop();
    fireEvent.click(screen.getByRole("tab", { name: "Coins" }));

    fireEvent.click(screen.getByText(/\$1.49/));
    await waitFor(() => expect(window.location.assign).toHaveBeenCalled());
    fireEvent.click(screen.getByText(/\$4.99/));

    expect(screen.getByText(/\$4.99/).closest("button")).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(global.fetch).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it.each([
    [".powerup-hint", "Hint Boost"],
    [".powerup-freeze", "Add Time"],
    [".powerup-double", "Double Points"]
  ])(
    "uses %s as %s when the bar around its icon is clicked",
    async (selector, powerupName) => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({
          message: "Used",
          powerups: { hintBoosts: 1, addTimes: 2, doublePoints: 3 }
        })
      });
      renderWithProviders();

      fireEvent.click(document.querySelector(selector));

      await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
      const [url, init] = global.fetch.mock.calls[0];
      expect(url).toMatch(/\/api\/lobby\/use-powerup\/abc123$/);
      expect(JSON.parse(init.body)).toEqual({ powerupName });
    }
  );

  it("uses a power-up once when its icon is double clicked", async () => {
    const finish = pendingRequest({
      message: "Used",
      powerups: { hintBoosts: 0, addTimes: 2, doublePoints: 3 },
      hintBoost: [0, 1]
    });
    renderWithProviders();

    const hint = document.querySelector(".powerup-hint .icon-value");
    fireEvent.click(hint);
    fireEvent.click(hint);
    finish();

    await waitFor(() =>
      expect(store.getState().lobby.powerups.hintBoosts).toBe(0)
    );
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("power-ups outside the lobby's own page", () => {
  it("are refused on the lobby list, which is also under /play", () => {
    store.dispatch({ type: "error/clearError" });
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/lobbies"]}>
          <CurrencyBar />
        </MemoryRouter>
      </Provider>
    );

    fireEvent.click(document.querySelector(".powerup-hint"));

    expect(store.getState().error.errorMessage).toBe(
      "You can only use powerups during an active game."
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("power-ups on the lobby's own page", () => {
  it("are used from the page with a trailing slash too", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        message: "Used",
        powerups: { hintBoosts: 1, addTimes: 2, doublePoints: 3 }
      })
    });
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/abc123/"]}>
          <CurrencyBar />
        </MemoryRouter>
      </Provider>
    );

    fireEvent.click(document.querySelector(".powerup-freeze"));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
  });
});

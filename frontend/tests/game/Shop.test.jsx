import "@testing-library/jest-dom";
import React from "react";
import { describe, it, vi, beforeEach, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import CurrencyBar from "../../src/components/game/subcomponents/CurrencyBar.tsx";
import store from "../../src/redux/store";
import { setLobby } from "../../src/redux/lobbySlice";
import { clearError } from "../../src/redux/errorSlice";
import { pendingCheckoutBalance } from "../../src/utils/pendingCheckout";

// Mock fetch
beforeEach(() => {
  sessionStorage.clear();
  vi.resetAllMocks();
  global.fetch = vi.fn();
  store.dispatch(clearError());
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

// A page fading in is a layer of its own, under the navigation: the Shop must be outside it, and the
// element that fades must be the layer that holds its place above the bar.
const shopLayer = () =>
  screen
    .getByRole("heading", { name: "Currency Shop" })
    .closest(".shop-overlay");

describe("Currency Bar + Shop", () => {
  it("draws the shop over the whole page, outside the page it opens from", () => {
    renderWithProviders();

    fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));

    expect(shopLayer().parentElement).toBe(document.body);
  });

  it("opens when plus button is clicked", async () => {
    renderWithProviders();

    fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));

    await waitFor(() => {
      expect(screen.getByText("Currency Shop")).toBeInTheDocument();
    });
  });

  it("initiates top-up and sends the player to checkout in the same tab", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ url: "https://checkout.com" })
    });

    renderWithProviders();

    fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));
    await screen.findByText("Currency Shop");

    fireEvent.click(screen.getByText(/\$1.49/));

    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith("https://checkout.com");
    });
    expect(pendingCheckoutBalance()).toBe(100);
    vi.unstubAllGlobals();
  });

  it("shows error when checkout fails", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({})
    });

    renderWithProviders();

    fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));
    await screen.findByText("Currency Shop");

    fireEvent.click(screen.getByText(/\$1.49/));

    await waitFor(() => {
      const state = store.getState();
      expect(state.error.errorMessage).toBe("Failed to start checkout.");
    });
  });

  // A success with an empty body carries no checkout address and no new balance.
  it.each([
    [
      "a top-up",
      () => screen.getByText(/\$1.49/),
      "Error creating checkout session."
    ],
    [
      "a power-up",
      () => screen.getAllByRole("button", { name: /40/i })[0],
      "Error purchasing powerup."
    ]
  ])(
    "tells the player %s failed when the server's answer is empty",
    async (_, buyButton, words) => {
      global.fetch.mockResolvedValueOnce({ ok: true, json: async () => null });
      renderWithProviders();
      fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));
      await screen.findByText("Currency Shop");

      fireEvent.click(buyButton());

      await waitFor(() =>
        expect(store.getState().error.errorMessage).toBe(words)
      );
      expect(store.getState().error.success).toBe(false);
      expect(store.getState().lobby.currency).toBe(100);
    }
  );

  it("purchases power-up and updates state", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        currency: 60,
        powerups: { hintBoosts: 2, addTimes: 2, doublePoints: 3 },
        message: "Hint Boost purchased successfully!"
      })
    });

    renderWithProviders();

    fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));
    await screen.findByText("Currency Shop");

    const hintButton = screen.getAllByRole("button", {
      name: /40/i
    })[0];

    fireEvent.click(hintButton);

    await waitFor(() => {
      const state = store.getState();
      expect(state.lobby.currency).toBe(60);
      expect(state.lobby.powerups.hintBoosts).toBe(2);
    });
  });

  it("handles failed purchase", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: "Not enough currency." })
    });

    renderWithProviders();

    fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));
    await screen.findByText("Currency Shop");

    const hintButton = screen.getAllByRole("button", {
      name: /40/i
    })[0];

    fireEvent.click(hintButton);

    await waitFor(() => {
      const state = store.getState();
      expect(state.error.errorMessage).toBe("Not enough currency.");
    });
  });

  it("displays currency and powerup counts from Redux store", () => {
    renderWithProviders();

    expect(screen.getByText("100")).toBeInTheDocument();

    expect(document.querySelector(".powerup-hint")).toHaveTextContent("1");
    expect(document.querySelector(".powerup-freeze")).toHaveTextContent("2");
    expect(document.querySelector(".powerup-double")).toHaveTextContent("3");
  });
});

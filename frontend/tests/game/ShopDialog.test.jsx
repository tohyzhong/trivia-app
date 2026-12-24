import "@testing-library/jest-dom";
import React from "react";
import { describe, it, vi, beforeEach, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import CurrencyBar from "../../src/components/game/subcomponents/CurrencyBar.tsx";
import store from "../../src/redux/store";
import { setLobby } from "../../src/redux/lobbySlice";
import { clearError } from "../../src/redux/errorSlice";

beforeEach(() => {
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

describe("Shop dialog", () => {
  it("is a named dialog, Esc closes and focus returns to the plus button", () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/abc123"]}>
          <CurrencyBar />
        </MemoryRouter>
      </Provider>
    );
    const plus = screen.getByRole("button", { name: "Open coin shop" });
    plus.focus();
    fireEvent.click(plus);
    expect(
      screen.getByRole("dialog", { name: "Currency Shop" })
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(plus).toHaveFocus();
  });

  it("closes on a backdrop click", () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/play/abc123"]}>
          <CurrencyBar />
        </MemoryRouter>
      </Provider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Open coin shop" }));
    const overlay = screen
      .getByRole("heading", { name: "Currency Shop" })
      .closest(".shop-overlay");
    fireEvent.mouseDown(overlay);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NavigationBar from "../src/components/navigationbar/NavigationBar.tsx";
import store from "../src/redux/store";
import { setCurrency } from "../src/redux/lobbySlice";
import { logout, setGuest, setUser } from "../src/redux/userSlice";
import { stubWidth } from "./utils/phone";

vi.mock("../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const account = () =>
  setUser({ username: "testuser", isAuthenticated: true, role: "user" });
const guest = () => setGuest("Guest-ABCD2345");

const show = (width, who, path = "/") => {
  const view = stubWidth(width);
  store.dispatch(who());
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <NavigationBar />
      </MemoryRouter>
    </Provider>
  );
  return view;
};
const menuButton = () => screen.queryByRole("button", { name: "Menu" });
const button = (name) => screen.queryByRole("button", { name });
const homeLink = () => screen.queryByRole("link", { name: "Home" });

beforeEach(() => {
  store.dispatch(logout());
});
afterEach(() => vi.unstubAllGlobals());

// The desktop bar needs about 1490 px for a 16-character name, so below 1536 the menu takes over.
describe.each([
  ["an account", account, "Logout"],
  ["a guest", guest, "End the guest session"]
])("the navigation for %s", (_who, who, exitLabel) => {
  it.each([768, 1000, 1535])("is behind the menu button at %i px", (width) => {
    show(width, who);
    expect(homeLink()).not.toBeInTheDocument();
    expect(button(exitLabel)).not.toBeInTheDocument();

    fireEvent.click(menuButton());

    expect(homeLink()).toBeInTheDocument();
    expect(button(exitLabel)).toBeInTheDocument();
    expect(button("How to play")).toBeInTheDocument();
  });

  it.each([1536, 1920])("is a bar with every way in it at %i px", (width) => {
    show(width, who);

    expect(menuButton()).not.toBeInTheDocument();
    expect(homeLink()).toBeInTheDocument();
    expect(button(exitLabel)).toBeInTheDocument();
    expect(button("How to play")).toBeInTheDocument();
  });
});

describe("the balance in the menu", () => {
  it("is left to the page's own bar wider than a phone", () => {
    store.dispatch(setCurrency(5000));
    show(1000, account, "/play");

    fireEvent.click(menuButton());

    expect(button(/open the shop/)).not.toBeInTheDocument();
  });
});

// Turning a tablet or resizing a window swaps the bar for the menu button and back.
describe("the width crossing the breakpoint with the menu in use", () => {
  it("leaves focus on the bar, not on the page", () => {
    const window_ = show(1000, account);
    fireEvent.click(menuButton());

    act(() => window_.resize(1600));

    expect(screen.getByRole("navigation")).toHaveFocus();
  });

  it("keeps the shop opened from the menu, and closes it to the bar", () => {
    store.dispatch(setCurrency(5000));
    const window_ = show(390, account, "/play");
    fireEvent.click(menuButton());
    fireEvent.click(button("5000 coins, open the shop"));

    act(() => window_.resize(1600));

    expect(
      screen.getByRole("heading", { name: "Currency Shop" })
    ).toBeInTheDocument();
    fireEvent.click(button("Close shop"));
    expect(screen.getByRole("navigation")).toHaveFocus();
  });
});

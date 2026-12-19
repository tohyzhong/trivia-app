import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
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
  stubWidth(width);
  store.dispatch(who());
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <NavigationBar />
      </MemoryRouter>
    </Provider>
  );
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
  ["an account", account],
  ["a guest", guest]
])("the navigation for %s", (_who, who) => {
  it.each([768, 1000, 1535])("is behind the menu button at %i px", (width) => {
    show(width, who);
    expect(homeLink()).not.toBeInTheDocument();
    expect(button("Logout")).not.toBeInTheDocument();

    fireEvent.click(menuButton());

    expect(homeLink()).toBeInTheDocument();
    expect(button("Logout")).toBeInTheDocument();
    expect(button("How to play")).toBeInTheDocument();
  });

  it.each([1536, 1920])("is a bar with every way in it at %i px", (width) => {
    show(width, who);

    expect(menuButton()).not.toBeInTheDocument();
    expect(homeLink()).toBeInTheDocument();
    expect(button("Logout")).toBeInTheDocument();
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

import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import NavigationBar from "../src/components/navigationbar/NavigationBar.tsx";
import HowToPlay from "../src/components/game/HowToPlay.tsx";
import store from "../src/redux/store";
import { logout, setUser } from "../src/redux/userSlice";
import { setCurrency } from "../src/redux/lobbySlice";
import { stubPhone } from "./utils/phone";

vi.mock("../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const renderBar = (path = "/") =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <NavigationBar />
      </MemoryRouter>
    </Provider>
  );

const menuButton = () => screen.getByRole("button", { name: "Menu" });
const openMenu = () => {
  fireEvent.click(menuButton());
  return screen.getByRole("dialog", { name: "Menu" });
};
const signIn = () =>
  store.dispatch(
    setUser({ username: "testuser", isAuthenticated: true, role: "user" })
  );

beforeEach(() => {
  stubPhone();
  store.dispatch(logout());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Navigation on a phone", () => {
  it("shows only the menu button until it is pressed", () => {
    signIn();
    renderBar();

    expect(menuButton()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const menu = within(openMenu());

    expect(menuButton()).toHaveAttribute("aria-expanded", "true");
    for (const name of ["Home", "About", "Profile", "Settings", "Help"])
      expect(menu.getByRole("link", { name })).toBeInTheDocument();
    expect(menu.getByRole("link", { name: "testuser" })).toBeInTheDocument();
    expect(
      menu.getByRole("button", { name: "Play The Rizz Quiz" })
    ).toBeInTheDocument();
    expect(
      menu.getByPlaceholderText("Search for a profile")
    ).toBeInTheDocument();
    expect(menu.getByRole("button", { name: "Logout" })).toBeInTheDocument();
  });

  it("offers sign-in instead of the account to a signed-out visitor", () => {
    renderBar();

    const menu = within(openMenu());

    expect(menu.getByRole("button", { name: "Login" })).toBeInTheDocument();
    expect(menu.getByRole("button", { name: "Sign Up" })).toBeInTheDocument();
    expect(menu.queryByRole("link", { name: "Profile" })).toBeNull();
    expect(menu.queryByRole("button", { name: "Logout" })).toBeNull();
  });
});

describe("Closing the phone menu", () => {
  beforeEach(signIn);

  it.each([
    [
      "its close button",
      () => fireEvent.click(screen.getByRole("button", { name: "Close menu" }))
    ],
    [
      "Escape",
      () => fireEvent.keyDown(document.activeElement, { key: "Escape" })
    ]
  ])("returns focus to the menu button after %s", (_way, close) => {
    renderBar();
    openMenu();
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveFocus();

    close();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();
  });

  it("closes when the player picks a link, also the page they are on", () => {
    renderBar("/about");

    fireEvent.click(within(openMenu()).getByRole("link", { name: "About" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();
  });

  // A press on empty space focuses the menu itself, which must still hear the keys.
  it("still closes by Escape after a press on empty space", () => {
    renderBar();
    const menu = openMenu();

    menu.focus();
    expect(menu).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes when the player searches for the profile already shown", () => {
    renderBar("/profile/bob");
    const menu = within(openMenu());

    fireEvent.change(menu.getByPlaceholderText("Search for a profile"), {
      target: { value: "bob" }
    });
    fireEvent.click(menu.getByRole("button", { name: "Search" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes when the player picks the suggestion for the profile shown", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => [{ username: "bob" }]
      }))
    );
    renderBar("/profile/bob");
    const menu = within(openMenu());

    fireEvent.change(menu.getByPlaceholderText("Search for a profile"), {
      target: { value: "bo" }
    });
    fireEvent.click(await menu.findByText("bob"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps Tab inside the open menu", () => {
    renderBar();
    openMenu();
    const first = screen.getByRole("button", { name: "Close menu" });
    const last = screen.getByRole("button", { name: "Logout" });
    const menu = screen.getByRole("dialog");

    menu.focus();
    fireEvent.keyDown(menu, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();

    first.focus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
  });
});

describe("Coins in the phone menu", () => {
  beforeEach(() => {
    signIn();
    store.dispatch(setCurrency(5000));
  });

  it("shows the balance on the game pages and opens the shop from it", () => {
    renderBar("/play/abc");
    openMenu();

    fireEvent.click(
      screen.getByRole("button", { name: "5000 coins, open the shop" })
    );

    const title = screen.getByRole("heading", { name: "Currency Shop" });
    expect(title.closest(".shop-overlay").parentElement).toBe(document.body);

    fireEvent.click(screen.getByRole("button", { name: "Close shop" }));

    expect(
      screen.queryByRole("heading", { name: "Currency Shop" })
    ).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();
  });

  // The balance is read with the game pages; elsewhere it is not known yet.
  it("shows no balance outside the game pages", () => {
    renderBar("/about");
    openMenu();

    expect(screen.queryByRole("button", { name: /open the shop/ })).toBeNull();
  });
});

describe("How to play from the phone menu", () => {
  beforeEach(signIn);

  const entry = () => screen.getByRole("button", { name: "How to play" });
  const cards = () => screen.queryByRole("dialog", { name: "How to play" });

  it("opens the cards over the menu only when the entry is pressed", () => {
    localStorage.clear();
    renderBar("/about");
    openMenu();

    expect(cards()).not.toBeInTheDocument();
    fireEvent.click(entry());

    expect(cards()).toBeInTheDocument();
  });

  it.each([
    ["Got it", () => fireEvent.click(screen.getByText("Got it"))],
    // What the browser sends a modal dialog for the Escape key: the key, then "cancel".
    [
      "Escape",
      () => {
        fireEvent.keyDown(cards(), { key: "Escape" });
        fireEvent(cards(), new Event("cancel"));
      }
    ]
  ])("closes with %s back to the entry, menu still open", (_way, close) => {
    renderBar();
    openMenu();
    fireEvent.click(entry());

    close();

    expect(cards()).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
    expect(entry()).toHaveFocus();
  });

  it("counts as seen, so the game page does not show them again", () => {
    localStorage.clear();
    renderBar();
    openMenu();
    fireEvent.click(entry());
    fireEvent.click(screen.getByText("Got it"));
    render(
      <MemoryRouter initialEntries={["/play"]}>
        <HowToPlay />
      </MemoryRouter>
    );

    expect(cards()).not.toBeInTheDocument();
  });
});

import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../src/redux/store";
import { setLobby } from "../src/redux/lobbySlice";
import {
  ACCOUNT,
  asGuest,
  at,
  fill,
  LOBBY,
  open,
  press,
  reset,
  server,
  sessionsStarted
} from "./utils/guestHarness";

const { socket, opened } = vi.hoisted(() => {
  const socket = {
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn()
  };
  socket.disconnect.mockReturnValue(socket);
  return { socket, opened: vi.fn() };
});

vi.mock("../src/context/useSocket", () => ({ useSocket: () => socket }));

vi.mock("../src/components/game/GameRoutes", () => ({
  default: () => {
    opened("Game");
    return <div>Game page</div>;
  }
}));

beforeEach(() => {
  reset();
  opened.mockClear();
  socket.connect.mockClear();
  socket.disconnect.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a guest session", () => {
  it.each(["desktop", "phone"])(
    "can sign out from the %s navigation and start a new guest",
    async (size) => {
      if (size === "phone") {
        vi.stubGlobal("matchMedia", () => ({
          matches: true,
          addEventListener: () => {},
          removeEventListener: () => {}
        }));
      }
      asGuest();
      open("/play");
      await screen.findByText("Game page");
      if (size === "phone")
        fireEvent.click(screen.getByRole("button", { name: "Menu" }));

      await press("End the guest session");

      // The reload that follows in a browser is not run here: the landing page is checked end to end.
      await waitFor(() => expect(store.getState().user.username).toBeFalsy());
      expect(server.guest).toBeUndefined();

      await press(/^play as guest$/i);
      await at("/play");
      expect(sessionsStarted()).toBe(1);
    }
  );

  it("by invite link is told playing with others takes an account, and reaches the lobby once signed up and in", async () => {
    asGuest();
    const invite = `/play/join/${LOBBY}`;
    const next = `next=${encodeURIComponent(invite)}`;
    open(invite);

    await at(`/auth/signup?${next}`);
    expect(
      await screen.findByText("Create a free account to play with others.")
    ).toBeInTheDocument();
    expect(opened).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("link", { name: "Log in here!" })
    ).toHaveAttribute("href", `/auth/login?${next}`);

    fill("Email", "player1@example.test");
    fill("Username", "player1");
    fill("Password", "Password1234!");
    fill("Confirm Password", "Password1234!");
    await press("Register");
    await at(`/auth/login?${next}`);

    fill("Username", "player1");
    fill("Password", "Password1234!");
    await press("Login");

    await at(invite);
  });

  it("leaves their guest lobby behind when they log in", async () => {
    asGuest();
    store.dispatch(
      setLobby({
        lobbyId: LOBBY,
        categories: [],
        currency: 0,
        powerups: {},
        status: "waiting"
      })
    );
    open("/auth/login");

    fireEvent.change(await screen.findByPlaceholderText("Username"), {
      target: { value: "player1" }
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "Password1234" }
    });
    await press("Login");

    await waitFor(() => expect(store.getState().user.username).toBe("player1"));
    expect(store.getState().lobby.lobbyId).toBeFalsy();
  });
});

describe("a browser signed in from another tab", () => {
  it.each([
    ["home", "/", "Play as Guest"],
    ["login", "/auth/login", "Play as guest"]
  ])(
    "lands a browser that signed in elsewhere on the game modes, from the %s page",
    async (_, path, button) => {
      open(path);
      await screen.findByRole("button", { name: button });
      // Another tab logs in: this one has not asked since.
      server.account = ACCOUNT;

      await press(button);

      await at("/play");
      expect(store.getState().user.username).toBe("player1");
      expect(store.getState().user.isAuthenticated).toBe(true);
      expect(socket.connect).toHaveBeenCalled();
    }
  );
});

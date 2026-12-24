import React from "react";
import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../src/redux/store";
import { logout } from "../src/redux/userSlice";
import {
  ACCOUNT,
  asGuest,
  at,
  BANNER,
  LOBBY,
  move,
  NAME,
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

// Pages that need an account record that they were opened: a guest must not get that far.
const page = vi.hoisted(() => (name) => () => ({
  default: () => {
    opened(name);
    return <div>{name} page</div>;
  }
}));
vi.mock("../src/components/game/GameRoutes", page("Game"));
vi.mock("../src/components/profilepage/ProfileRoutes", page("Profile"));
vi.mock("../src/components/settingspage/SettingsRoutes", page("Settings"));
vi.mock("../src/components/leaderboard/LeaderboardRoutes", page("Board"));
vi.mock(
  "../src/components/questionrequest/QuestionRequestRoutes",
  page("Submit")
);
vi.mock("../src/components/about/AboutPage", page("About"));
vi.mock("../src/components/contact/ContactForm", page("Contact"));

beforeEach(() => {
  reset();
  opened.mockClear();
  socket.connect.mockClear();
  socket.disconnect.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("guest entry", () => {
  it("offers a visitor guest play or an account on the home page, and says what each allows", async () => {
    open("/");

    expect(
      await screen.findByRole("button", { name: "Play as Guest" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Log In / Sign Up" })
    ).toHaveAttribute("href", "/auth/login");
    expect(
      screen.getByText(
        "Guests can play solo modes. Co-op and versus need an account."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText("Get Started")).not.toBeInTheDocument();
  });

  // The game modes are read from their top, however far down the button was.
  it("shows the game modes from the top of the page", async () => {
    vi.stubGlobal("scrollTo", vi.fn());
    open("/");

    await press("Play as Guest");
    await screen.findByText("Game page");

    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it.each([
    ["home", "/", "Play as Guest"],
    ["login", "/auth/login", "Play as guest"]
  ])(
    "starts a guest session from the %s page and opens the game modes",
    async (_, path, button) => {
      open(path);

      await press(button);

      await at("/play");
      expect(await screen.findByText("Game page")).toBeInTheDocument();
      expect(store.getState().user.username).toBe(NAME);
      // A guest is not an account: the sign-in and sign-up pages stay open to them.
      expect(store.getState().user.isAuthenticated).toBeFalsy();
      // The live connection was refused without a session, so it is opened again.
      expect(socket.connect).toHaveBeenCalled();
    }
  );

  it("shows a guest the guest-session copy on the home page, not Play as Guest", async () => {
    asGuest();
    open("/");

    expect(
      await screen.findByText(
        "You are playing as a guest — sign up to keep your scores."
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /play as guest/i })
    ).not.toBeInTheDocument();
    expect(sessionsStarted()).toBe(0);
  });

  it("says why no guest session could start", async () => {
    server.refusal = "Too many requests. Try again later.";
    open("/");

    await press("Play as Guest");

    expect(
      await screen.findByText("Too many requests. Try again later.")
    ).toBeInTheDocument();
    await at("/");
    expect(store.getState().user.username).toBeFalsy();
  });
});

describe("a guest", () => {
  it.each([
    "/profile",
    "/profile/someone",
    "/settings",
    "/leaderboard",
    "/question-request",
    "/play/lobbies",
    "/PROFILE",
    "/Play/Lobbies"
  ])(
    "is sent from %s to sign up with the reason, without the page opening",
    async (path) => {
      asGuest();

      open(path);

      await at("/auth/signup");
      expect(
        await screen.findByText("Create a free account to use that page.")
      ).toBeInTheDocument();
      expect(
        await screen.findByRole("button", { name: "Register" })
      ).toBeInTheDocument();
      expect(opened).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["/play", "Game page"],
    [`/play/${LOBBY}`, "Game page"],
    ["/about", "About page"],
    ["/contact", "Contact page"],
    ["/PLAY", "Game page"],
    ["/settings/verify-action", "Settings page"],
    ["/noaccess", "Access Denied"],
    ["/typo", "Access Denied"]
  ])("can open %s", async (path, shown) => {
    asGuest();

    open(path);

    expect(await screen.findByText(shown)).toBeInTheDocument();
    await at(path);
  });

  it.each(["/", "/play", "/about"])(
    "is offered sign-up by a banner on %s",
    async (path) => {
      asGuest();

      open(path);

      expect(
        await screen.findByRole("link", { name: "Sign up" })
      ).toHaveAttribute("href", "/auth/signup");
    }
  );

  it("does not open a page already loaded when they move to it inside the app", async () => {
    server.account = ACCOUNT;
    const signedIn = open("/leaderboard");
    await screen.findByText("Board page");
    signedIn.unmount();
    server.account = undefined;
    store.dispatch(logout());
    opened.mockClear();
    asGuest();
    open("/");
    await screen.findByRole("link", { name: "Sign up" });

    act(() => move("/leaderboard"));

    await at("/auth/signup");
    expect(opened).not.toHaveBeenCalled();
  });

  it("sees no banner over a lobby, whose screen is laid out in full", async () => {
    asGuest();

    open(`/play/${LOBBY}`);

    await screen.findByText("Game page");
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });
});

describe("the banner", () => {
  it("is not shown to a visitor who has no guest session", async () => {
    open("/");

    await screen.findByRole("button", { name: "Play as Guest" });
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });
});

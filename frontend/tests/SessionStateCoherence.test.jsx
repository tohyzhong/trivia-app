import React from "react";
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import {
  ACCOUNT,
  asGuest,
  at,
  open,
  reset,
  server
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

describe("a guest on the home page", () => {
  it("is not offered Play as guest again, and is offered Log In and Sign Up instead", async () => {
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
    expect(
      screen.queryByText(
        "Guests can play solo modes. Co-op and versus need an account."
      )
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log In" })).toHaveAttribute(
      "href",
      "/auth/login"
    );
    expect(screen.getByRole("link", { name: "Sign Up" })).toHaveAttribute(
      "href",
      "/auth/signup"
    );
  });

  it("still reaches the login page, without a Play as guest button", async () => {
    asGuest();
    open("/auth/login");

    expect(await screen.findByPlaceholderText("Username")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /play as guest/i })
    ).not.toBeInTheDocument();
    await at("/auth/login");
  });
});

describe("a signed-in account", () => {
  it.each(["/auth/login", "/auth/signup", "/auth/forgotpassword"])(
    "is sent from %s to the home page instead of the form",
    async (path) => {
      server.account = ACCOUNT;
      open(path);

      await at("/");
    }
  );

  it("can still open a mailed password-reset link", async () => {
    server.account = ACCOUNT;
    open("/auth/forgotpassword#token=reset-token");

    expect(await screen.findByPlaceholderText("Email")).toBeInTheDocument();
    await at("/auth/forgotpassword");
  });

  it("can still open a mailed verify-action link", async () => {
    server.account = ACCOUNT;
    open("/settings/verify-action");

    expect(await screen.findByText("Settings page")).toBeInTheDocument();
    await at("/settings/verify-action");
  });
});

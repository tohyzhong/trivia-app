import React, { useEffect } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate
} from "react-router-dom";
import App from "../src/App.tsx";
import store from "../src/redux/store";
import { logout, setGuest } from "../src/redux/userSlice";
import { clearLobby, setLobby } from "../src/redux/lobbySlice";
import { clearError } from "../src/redux/errorSlice";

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

const NAME = "Guest-ABCD2345";
const LOBBY = "1c9e4a52-5d0b-4f3a-9a57-2b8f6d0e1c44";
const BANNER = "Playing as guest - sign up to keep your scores";

const ACCOUNT = {
  username: "player1",
  email: "player1@example.test",
  verified: true,
  chatBan: false,
  gameBan: false,
  role: "user"
};

// The server as the session routes answer: no cookie, a guest's, or an account's.
let server;
const reply = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: async () => body
  });
const fakeFetch = vi.fn((url) => {
  const path = new URL(url).pathname;
  if (path === "/api/auth/logout") {
    server.guest = undefined;
    server.account = undefined;
    return reply({ message: "Logged out successfully" });
  }
  if (path === "/api/auth/register") return reply({});
  if (path === "/api/auth/guest") {
    if (server.account)
      return reply({ message: "You are already signed in." }, 409);
    if (server.refusal) return reply({ message: server.refusal }, 429);
    server.guest = NAME;
    return reply({ username: NAME, guest: true });
  }
  if (path === "/api/auth/login") {
    server.account = ACCOUNT;
    return reply(ACCOUNT);
  }
  if (path === "/api/auth/me") {
    if (server.account) return reply({ guest: false, ...server.account });
    return reply(
      server.guest
        ? {
            username: server.guest,
            guest: true,
            verified: true,
            role: "guest",
            email: null
          }
        : { guest: true }
    );
  }
  return reply({ message: `unexpected ${path}` }, 500);
});

const sessionsStarted = () =>
  fakeFetch.mock.calls.filter(([url]) => url.endsWith("/api/auth/guest"))
    .length;

let go;
const Where = () => {
  const navigate = useNavigate();
  useEffect(() => {
    go = navigate;
  });
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
};

const open = (path) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/*"
            element={
              <>
                <App />
                <Where />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const asGuest = () => {
  server.guest = NAME;
  store.dispatch(setGuest(NAME));
};

const at = (path) =>
  waitFor(() => expect(screen.getByTestId("location").textContent).toBe(path));

const press = async (name) =>
  fireEvent.click(await screen.findByRole("button", { name }));

const fill = (placeholder, value) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), {
    target: { value }
  });

beforeEach(() => {
  server = {};
  opened.mockClear();
  fakeFetch.mockClear();
  socket.connect.mockClear();
  socket.disconnect.mockClear();
  store.dispatch(logout());
  store.dispatch(clearLobby());
  store.dispatch(clearError());
  vi.stubGlobal("fetch", fakeFetch);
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

  it("goes on with the session a guest already has", async () => {
    asGuest();
    open("/");

    await press("Play as Guest");

    await at("/play");
    expect(sessionsStarted()).toBe(0);
  });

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

      expect(await screen.findByRole("link", { name: BANNER })).toHaveAttribute(
        "href",
        "/auth/signup"
      );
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
    await screen.findByRole("link", { name: BANNER });

    act(() => go("/leaderboard"));

    await at("/auth/signup");
    expect(opened).not.toHaveBeenCalled();
  });

  it("sees no banner over a lobby, whose screen is laid out in full", async () => {
    asGuest();

    open(`/play/${LOBBY}`);

    await screen.findByText("Game page");
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });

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

      await press("Logout");

      // The reload that follows in a browser is not run here: the landing page is checked end to end.
      await waitFor(() => expect(store.getState().user.username).toBeFalsy());
      expect(server.guest).toBeUndefined();

      await press(/^play as guest$/i);
      await at("/play");
      expect(sessionsStarted()).toBe(1);
    }
  );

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

describe("the banner", () => {
  it("is not shown to a visitor who has no guest session", async () => {
    open("/");

    await screen.findByRole("button", { name: "Play as Guest" });
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });
});

import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import App from "../src/App.tsx";
import store from "../src/redux/store";
import { logout, setUser } from "../src/redux/userSlice";

const { socket } = vi.hoisted(() => ({
  socket: { on: vi.fn(), off: vi.fn(), connect: vi.fn() }
}));

vi.mock("../src/context/SocketContext", () => ({ useSocket: () => socket }));
vi.mock("../src/hooks/useAuth", () => ({ default: () => true }));
vi.mock("../src/hooks/useLobbySocketRedirect", () => ({
  useLobbySocketRedirect: () => {}
}));
vi.mock("../src/components/navigationbar/NavigationBar", () => ({
  default: () => <div>MockNav</div>
}));
vi.mock("../src/components/about/AboutPage", () => ({
  default: () => <div>About Page</div>
}));
vi.mock("../src/components/authentication/Authentication", () => ({
  default: () => <div>Auth Page</div>
}));

const PING_INTERVAL = 2 * 60 * 1000;

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
};

const signIn = () =>
  store.dispatch(
    setUser({
      username: "player1",
      email: "player1@example.test",
      verified: true,
      chatBan: false,
      gameBan: false,
      role: "user"
    })
  );

async function renderOnAboutPage() {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/about"]}>
        <Routes>
          <Route
            path="/*"
            element={
              <>
                <App />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  await screen.findByText("About Page");
}

const connectErrorHandler = () =>
  socket.on.mock.calls.find(([event]) => event === "connect_error")?.[1];

const SIGN_IN_PAGE = "/auth/login?error=login_required";

beforeEach(() => {
  socket.on.mockClear();
  socket.off.mockClear();
  socket.connect.mockClear();
  store.dispatch(logout());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a session that ended", () => {
  const pingAfterInterval = async (status) => {
    // Only the interval is faked, and before the page starts it.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    signIn();
    await renderOnAboutPage();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("{}", { status })))
    );
    await act(() => vi.advanceTimersByTimeAsync(PING_INTERVAL));
  };

  it("signs the player out and sends them to sign in when the ping answers 401", async () => {
    await pingAfterInterval(401);

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(SIGN_IN_PAGE)
    );
    expect(store.getState().user.username).toBeFalsy();
  });

  it("leaves the player signed in when the ping answers 200", async () => {
    await pingAfterInterval(200);

    expect(store.getState().user.username).toBe("player1");
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/about$/);
  });

  it("signs the player out and sends them to sign in when the socket refuses the session", async () => {
    signIn();
    await renderOnAboutPage();

    act(() => connectErrorHandler()(new Error("Authentication error")));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(SIGN_IN_PAGE)
    );
    expect(store.getState().user.username).toBeFalsy();
  });

  it("keeps the player signed in and connects again when the server could not check the session", async () => {
    signIn();
    await renderOnAboutPage();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    act(() => connectErrorHandler()(new Error("Session check failed")));
    expect(socket.connect).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(store.getState().user.username).toBe("player1");
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/about$/);
  });

  it("ignores other socket connection errors", async () => {
    signIn();
    await renderOnAboutPage();

    act(() => connectErrorHandler()(new Error("xhr poll error")));

    expect(store.getState().user.username).toBe("player1");
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/about$/);
  });

  it("does not watch the socket for a visitor who is not signed in", async () => {
    await renderOnAboutPage();

    expect(connectErrorHandler()).toBeUndefined();
  });
});

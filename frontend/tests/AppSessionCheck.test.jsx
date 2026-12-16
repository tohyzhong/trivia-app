import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import App from "../src/App.tsx";
import store from "../src/redux/store";
import { logout, setUser } from "../src/redux/userSlice";

// The session check is the real one: only the socket and the page chrome are replaced.
vi.mock("../src/context/useSocket", () => ({ useSocket: () => null }));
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

const CHECK_INTERVAL = 2 * 60 * 1000;
const SIGN_IN_PAGE = "/auth/login?error=login_required";

const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{pathname + search}</span>;
};

const account = {
  guest: false,
  username: "player1",
  email: "player1@example.test",
  verified: true,
  chatBan: false,
  gameBan: false,
  role: "user"
};

const serverAnswer = (status, body = account) =>
  Promise.resolve({ status, ok: status < 400, json: async () => body });

beforeEach(() => {
  store.dispatch(logout());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a session that ended while the page was open", () => {
  const checkAfterInterval = async (status, body) => {
    // Only the interval is faked, and before the page starts it.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    store.dispatch(setUser(account));
    vi.stubGlobal(
      "fetch",
      vi.fn(() => serverAnswer(200))
    );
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
    vi.stubGlobal(
      "fetch",
      vi.fn(() => serverAnswer(status, body))
    );
    await act(() => vi.advanceTimersByTimeAsync(CHECK_INTERVAL));
  };

  it("signs the player out and sends them to sign in when the server answers 401", async () => {
    await checkAfterInterval(401);

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(SIGN_IN_PAGE)
    );
    expect(store.getState().user.username).toBeFalsy();
  });

  it("signs the player out the same way when the session cookie is gone", async () => {
    await checkAfterInterval(200, { guest: true });

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(SIGN_IN_PAGE)
    );
    expect(store.getState().user.username).toBeFalsy();
  });

  it("leaves the player signed in when the server answers 200", async () => {
    await checkAfterInterval(200);

    expect(store.getState().user.username).toBe("player1");
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/about$/);
  });

  it("leaves the player signed in when the server fails", async () => {
    await checkAfterInterval(503);

    expect(store.getState().user.username).toBe("player1");
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/about$/);
  });
});

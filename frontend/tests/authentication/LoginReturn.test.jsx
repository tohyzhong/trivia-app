import React from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { logout, setUser } from "../../src/redux/userSlice";
import { clearError, setError } from "../../src/redux/errorSlice";
import LoginPage from "../../src/components/authentication/subcomponents/LoginPage";

const { socket } = vi.hoisted(() => {
  const socket = { disconnect: vi.fn(), connect: vi.fn() };
  socket.disconnect.mockReturnValue(socket);
  return { socket };
});

vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));

const account = {
  username: "player1",
  email: "player1@example.test",
  verified: true,
  chatBan: false,
  gameBan: false,
  role: "user"
};

const Where = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
};

const renderLogin = (url) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/auth/login" element={<LoginPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const reply = (body, ok = true) =>
  Promise.resolve({ ok, status: ok ? 200 : 400, json: async () => body });

const signIn = () => {
  fireEvent.change(screen.getByPlaceholderText("Username"), {
    target: { value: "player1" }
  });
  fireEvent.change(screen.getByPlaceholderText("Password"), {
    target: { value: "Password1234" }
  });
  fireEvent.click(screen.getByRole("button", { name: /login/i }));
};

const nextParam = (path) => `/auth/login?next=${encodeURIComponent(path)}`;

beforeEach(() => {
  socket.disconnect.mockClear();
  socket.connect.mockClear();
  store.dispatch(logout());
  store.dispatch(clearError());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("returning to the page the visitor asked for", () => {
  it("opens the requested page after sign-in", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(account))
    );
    renderLogin(
      `/auth/login?error=login_required&next=${encodeURIComponent("/play/join/abc?x=1")}`
    );

    signIn();

    expect(await screen.findByTestId("location")).toHaveTextContent(
      "/play/join/abc?x=1"
    );
  });

  it("opens a fresh live connection, which the server refused before there was a session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(account))
    );
    renderLogin("/auth/login");

    signIn();
    await screen.findByTestId("location");

    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(socket.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
      socket.connect.mock.invocationCallOrder[0]
    );
  });

  it("opens the home page after sign-in when no page was asked for", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(account))
    );
    renderLogin("/auth/login");

    signIn();

    expect(await screen.findByTestId("location")).toHaveTextContent(/^\/$/);
  });

  it.each(["/leaderboard", "/profile/auth"])(
    "sends a visitor who is already signed in on to %s",
    async (target) => {
      store.dispatch(setUser(account));

      renderLogin(nextParam(target));

      const location = await screen.findByTestId("location");
      expect(location.textContent).toBe(target);
    }
  );

  it.each([
    ["another site", "https://evil.example/phish"],
    ["a protocol-relative address", "//evil.example"],
    ["a backslash address", "/\\evil.example"],
    ["a tab before the second slash", "/\t/evil.example"],
    ["a newline before the second slash", "/\n/evil.example"],
    ["a carriage return before the second slash", "/\r/evil.example"],
    ['a dot segment that leaves "//"', "/.//evil.example"],
    ["an address the browser cannot parse", "//"],
    ["a host the browser cannot parse", "//["],
    ["a relative path", "play"],
    ["the sign-in page itself", "/auth/login?next=/play"],
    ["the sign-in address with nothing after it", "/auth"],
    ["a page of another site", "//evil.example/phish"]
  ])("opens the home page, not %s", async (_, target) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(account))
    );
    renderLogin(nextParam(target));

    signIn();

    expect(await screen.findByTestId("location")).toHaveTextContent(/^\/$/);
  });
});

describe("the sign-in reason", () => {
  it("shows the message for a known reason", () => {
    renderLogin("/auth/login?error=login_required");

    expect(store.getState().error.errorMessage).toBe(
      "You must be logged in to view this page."
    );
  });

  it("removes the sign-in reason once the visitor is signed in", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(account))
    );
    renderLogin(
      `/auth/login?error=login_required&next=${encodeURIComponent("/leaderboard")}`
    );
    expect(store.getState().error.errorMessage).toBe(
      "You must be logged in to view this page."
    );

    signIn();
    await screen.findByTestId("location");

    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("shows no message for a reason that is a built-in object key", () => {
    renderLogin("/auth/login?error=__proto__");

    expect(screen.getByPlaceholderText("Username")).toBeInTheDocument();
    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("leaves a message that is already showing when there is no reason", () => {
    store.dispatch(setError({ errorMessage: "Keep me", success: false }));

    renderLogin("/auth/login");

    expect(store.getState().error.errorMessage).toBe("Keep me");
  });
});

describe("signing in when the request does not go through", () => {
  it("says the server could not be reached and lets the visitor try again", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockImplementation(() => reply(account))
    );
    renderLogin("/auth/login");

    signIn();
    expect(
      await screen.findByText(/could not reach the server/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /login/i }));
    expect(await screen.findByTestId("location")).toHaveTextContent(/^\/$/);
  });

  it("sends one request when the button is pressed twice", async () => {
    let finish;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    const fetchMock = vi.fn(() => pending);
    vi.stubGlobal("fetch", fetchMock);
    renderLogin("/auth/login");

    signIn();
    fireEvent.click(screen.getByRole("button", { name: /login/i }));
    fireEvent.click(screen.getByRole("button", { name: /login/i }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish({ ok: true, status: 200, json: async () => account });
    await waitFor(() => expect(store.getState().user.username).toBe("player1"));
  });
});

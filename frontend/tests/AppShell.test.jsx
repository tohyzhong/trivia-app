import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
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
import { logout, setUser } from "../src/redux/userSlice";

const auth = vi.hoisted(() => ({ checked: true }));

vi.mock("../src/hooks/useAuth", () => ({ default: () => auth.checked }));
vi.mock("../src/hooks/useLobbySocketRedirect", () => ({
  useLobbySocketRedirect: () => {}
}));
vi.mock("../src/context/useSocket", () => ({ useSocket: () => null }));
vi.mock("../src/components/navigationbar/NavigationBar", () => ({
  default: ({ authPending }) => (
    <div>{authPending ? "Navbar (checking)" : "Navbar"}</div>
  )
}));
vi.mock("../src/components/about/AboutPage", () => ({
  default: () => <div>About Page</div>
}));
vi.mock("../src/components/authentication/Authentication", () => ({
  default: () => <div>Auth Page</div>
}));

// The real page would call the server, and loads slowly enough to outlast a wait.
vi.mock("../src/components/settingspage/SettingsRoutes", () => ({
  default: () => <div>Settings Page</div>
}));

const Where = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="location">{pathname + search}</span>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
};

const renderAt = (...urls) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={urls} initialIndex={urls.length - 1}>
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

beforeEach(() => {
  auth.checked = true;
  store.dispatch(logout());
});

describe("the page while the session is being checked", () => {
  it("shows the navigation bar and a loading indicator, not a blank page", () => {
    auth.checked = false;

    renderAt("/about");

    expect(screen.getByText("Navbar (checking)")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: /loading/i })).toBeVisible();
    expect(screen.queryByText("About Page")).not.toBeInTheDocument();
  });

  it("shows the page and no indicator once the session is checked", async () => {
    renderAt("/about");

    expect(await screen.findByText("About Page")).toBeInTheDocument();
    expect(screen.getByText("Navbar")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("a signed-out visitor who asks for a page that needs an account", () => {
  it("is sent to sign in, with the page they asked for kept", async () => {
    renderAt("/play/join/abc?x=1");

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/auth/login?error=login_required&next=%2Fplay%2Fjoin%2Fabc%3Fx%3D1"
      )
    );
  });
});

const at = () => screen.getByTestId("location").textContent;
const signInPlayer = (change = {}) =>
  store.dispatch(
    setUser({ username: "me", verified: true, gameBan: false, ...change })
  );

describe("an account that loses access while a page is open", () => {
  it("moves a player who is banned from the game to the settings", async () => {
    signInPlayer();
    renderAt("/nowhere");
    expect(at()).toBe("/nowhere");

    act(() => {
      signInPlayer({ gameBan: true });
    });

    await waitFor(() => expect(at()).toBe("/settings"));
  });

  it("sends a player who is signed out to sign in", async () => {
    signInPlayer();
    renderAt("/nowhere");

    act(() => {
      store.dispatch(logout());
    });

    await waitFor(() =>
      expect(at()).toBe("/auth/login?error=login_required&next=%2Fnowhere")
    );
  });
});

describe("Back after being sent to sign in", () => {
  it("returns to the page before, not to the one that needs an account", async () => {
    renderAt("/about", "/nowhere");
    await waitFor(() => expect(at()).toMatch(/^\/auth\/login/));

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    await waitFor(() => expect(at()).toBe("/about"));
  });
});

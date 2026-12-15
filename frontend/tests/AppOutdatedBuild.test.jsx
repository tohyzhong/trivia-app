import React from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.tsx";
import store from "../src/redux/store";
import { logout, setUser } from "../src/redux/userSlice";
import {
  OUTDATED_MESSAGE,
  sendClientVersion
} from "../src/utils/clientVersion";

const { socket } = vi.hoisted(() => ({
  socket: { on: vi.fn(), off: vi.fn() }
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

const realFetch = window.fetch;

beforeEach(() => {
  socket.on.mockClear();
  store.dispatch(logout());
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
});

afterEach(() => {
  window.fetch = realFetch;
});

async function renderApp() {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/about"]}>
        <App />
      </MemoryRouter>
    </Provider>
  );
  await screen.findByText("About Page");
}

describe("an outdated build", () => {
  it("shows a reload banner once the server answers 426 to an API call", async () => {
    window.fetch = vi.fn(async () => new Response("{}", { status: 426 }));
    sendClientVersion();
    await renderApp();
    expect(screen.queryByRole("alert")).toBeNull();

    await act(() => fetch(`${import.meta.env.VITE_API_URL}/api/lobby/check`));

    expect(screen.getByRole("alert")).toHaveTextContent(OUTDATED_MESSAGE);
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  });

  it("shows the banner when the socket handshake is refused for the build", async () => {
    await renderApp();
    const onConnectError = socket.on.mock.calls.find(
      ([event]) => event === "connect_error"
    )[1];

    act(() => onConnectError(new Error(OUTDATED_MESSAGE)));

    expect(screen.getByRole("alert")).toHaveTextContent(OUTDATED_MESSAGE);
  });
});

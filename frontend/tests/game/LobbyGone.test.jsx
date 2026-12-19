import React from "react";
import { act, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import { setLobby } from "../../src/redux/lobbySlice";
import { useLobbySocketRedirect } from "../../src/hooks/useLobbySocketRedirect";
import { createFakeSocket } from "./fakeSocket";
import { resetStore } from "./lobbySessionHarness";
import { LocationSpy } from "./locationSpy";
import { onLobby, onResults, openLobby } from "./resultsHarness";

const socket = createFakeSocket();
vi.mock("../../src/context/useSocket", () => ({ useSocket: () => socket }));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

beforeEach(() => resetStore("alex"));
afterEach(() => vi.unstubAllGlobals());

let place;
// The app listens for the notice on every page, not only in the lobby.
const App = () => {
  useLobbySocketRedirect();
  return <LocationSpy onLocation={({ pathname }) => (place = pathname)} />;
};

// The tab holds the lobby and shows the results of its last match.
const openResults = async () => {
  await openLobby(undefined, <App />);
  await act(async () =>
    store.dispatch(setLobby({ lobbyId: "abc123", powerups: {} }))
  );
  expect(onResults()).toBe(true);
};

const notice = (lobbyId) => act(async () => socket.fire("updateKick", lobbyId));

// Sent to every tab of an account that left or was kicked, from this tab or another.
describe("the notice that this account is out of a lobby", () => {
  it("closes the results and the lobby view of that lobby", async () => {
    await openResults();

    await notice("abc123");

    expect(onResults()).toBe(false);
    expect(onLobby()).toBe(false);
    expect(place).toBe("/play");
    expect(store.getState().lobby.lobbyId).toBeNull();
  });

  // The router takes a typed or bookmarked address in either form for the lobby page.
  it.each(["/play/abc123/", "/PLAY/ABC123"])(
    "leaves the lobby page at %s",
    async (address) => {
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={[address]}>
            <App />
          </MemoryRouter>
        </Provider>
      );

      await notice("abc123");

      expect(place).toBe("/play");
    }
  );

  it("does nothing when it names another lobby", async () => {
    await openResults();

    await notice("zzz999");

    expect(onResults()).toBe(true);
    expect(place).toBe("/play/abc123");
    expect(store.getState().lobby.lobbyId).toBe("abc123");
  });
});

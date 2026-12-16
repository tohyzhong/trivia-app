import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import useAuth from "../../src/hooks/useAuth.tsx";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";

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

const wrapper = ({ children }) => (
  <Provider store={store}>
    <MemoryRouter>{children}</MemoryRouter>
  </Provider>
);

const checkSession = async (fetchMock) => {
  vi.stubGlobal("fetch", fetchMock);
  const { result } = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(result.current).toBe(true));
};

describe("useAuth session check", () => {
  beforeEach(() => {
    signIn();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps the player signed in when the request fails to reach the server", async () => {
    await checkSession(
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    expect(store.getState().user.username).toBe("player1");
  });

  it("keeps the player signed in when the request is aborted", async () => {
    await checkSession(
      vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError"))
    );

    expect(store.getState().user.username).toBe("player1");
  });

  it("keeps the player signed in on a server error", async () => {
    await checkSession(
      vi.fn().mockResolvedValue(new Response("{}", { status: 500 }))
    );

    expect(store.getState().user.username).toBe("player1");
  });

  it("signs the player out when the server answers 401", async () => {
    await checkSession(
      vi.fn().mockResolvedValue(new Response("{}", { status: 401 }))
    );

    expect(store.getState().user.username).toBeUndefined();
  });

  it("reads a refused answer to its end, so the browser can finish the request", async () => {
    const refused = new Response('{"message":"Not authenticated"}', {
      status: 401
    });

    await checkSession(vi.fn().mockResolvedValue(refused));

    expect(refused.bodyUsed).toBe(true);
  });

  it("refreshes the user from a valid session", async () => {
    await checkSession(
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          username: "player1",
          email: "new@example.test",
          verified: true,
          chatBan: false,
          gameBan: false,
          role: "admin"
        })
      })
    );

    expect(store.getState().user.role).toBe("admin");
  });
});

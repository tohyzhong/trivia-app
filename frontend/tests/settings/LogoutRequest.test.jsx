import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { useLogoutRequest } from "../../src/components/settingspage/useLogoutRequest";

const logOut = async (status) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: status < 400,
      status,
      json: async () => ({})
    }))
  );
  const { result } = renderHook(() => useLogoutRequest(), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>
  });
  let confirmed;
  await act(async () => {
    confirmed = await result.current();
  });
  return confirmed;
};

beforeEach(() => {
  store.dispatch(setUser({ username: "alice", verified: true }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ending the session from the settings pages", () => {
  it("posts the logout, signs this browser out and says it was confirmed", async () => {
    const confirmed = await logOut(200);

    const [url, init] = global.fetch.mock.calls[0];
    expect([url, init.method]).toEqual([
      "http://api.test/api/auth/logout",
      "POST"
    ]);
    expect(confirmed).toBe(true);
    expect(store.getState().user.username).toBeFalsy();
  });

  it("says it was not confirmed when the server failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const confirmed = await logOut(500);

    expect(confirmed).toBe(false);
  });
});

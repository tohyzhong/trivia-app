import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import { useOwnProfile } from "../../src/components/settingspage/useOwnProfile";

// Behaves as fetch does: a reply arrives when told to, unless its request was aborted first.
const profileServer = () => {
  const answer = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url, { signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
          const username = url.split("/").pop();
          answer[username] = () =>
            resolve({
              ok: true,
              status: 200,
              json: async () => ({ username })
            });
        })
    )
  );
  return answer;
};

const renderProfileOf = (username) =>
  renderHook(({ name }) => useOwnProfile(name), {
    initialProps: { name: username },
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>
  });

beforeEach(() => {
  store.dispatch(clearError());
});

afterEach(() => vi.unstubAllGlobals());

describe("the signed-in player's own profile", () => {
  it("is not asked for when nobody is signed in", () => {
    profileServer();

    renderProfileOf("");

    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("is that of the latest player, with no failure from the one before", async () => {
    const answer = profileServer();
    const { result, rerender } = renderProfileOf("alice");

    await act(async () => rerender({ name: "bob" }));
    await act(async () => answer.bob());
    await act(async () => answer.alice());

    expect(result.current.user).toEqual({ username: "bob" });
    expect(result.current.loadFailed).toBe(false);
    expect(store.getState().error.errorMessage).toBeNull();
  });
});

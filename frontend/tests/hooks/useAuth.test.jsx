import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Provider } from "react-redux";
import { MemoryRouter, useNavigate } from "react-router-dom";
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
      vi
        .fn()
        .mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    );

    expect(store.getState().user.username).toBe("player1");
  });

  it("signs the player out when the server answers 401", async () => {
    await checkSession(
      vi
        .fn()
        .mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })
    );

    expect(store.getState().user.username).toBeUndefined();
  });

  it("signs out a remembered player the server now answers as a guest", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ guest: true })
    });
    await checkSession(fetchMock);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/me$/),
      expect.objectContaining({ method: "GET", credentials: "include" })
    );
    expect(store.getState().user.username).toBeUndefined();
    expect(store.getState().user.isAuthenticated).toBeUndefined();
  });

  it("refreshes the user from a valid session", async () => {
    await checkSession(
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          guest: false,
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

describe("useAuth when answers arrive out of order", () => {
  const account = (username) => ({
    ok: true,
    status: 200,
    json: async () => ({
      username,
      email: `${username}@example.test`,
      verified: true,
      chatBan: false,
      gameBan: false,
      role: "user"
    })
  });

  it("ignores the answer of an earlier check that arrives after a newer one", async () => {
    const answers = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => answers.push(resolve)))
    );
    const { result } = renderHook(
      () => ({ checked: useAuth(), navigate: useNavigate() }),
      { wrapper }
    );
    await waitFor(() => expect(answers).toHaveLength(1));
    act(() => result.current.navigate("/next-page"));
    await waitFor(() => expect(answers).toHaveLength(2));

    await act(async () => answers[1](account("newer")));
    await act(async () => answers[0](account("older")));

    expect(store.getState().user.username).toBe("newer");
    vi.unstubAllGlobals();
  });
});

describe("useAuth first check", () => {
  it("is not done until the latest check has answered, even if an earlier one answers first", async () => {
    const answers = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => answers.push(resolve)))
    );
    const { result } = renderHook(
      () => ({ checked: useAuth(), navigate: useNavigate() }),
      { wrapper }
    );
    await waitFor(() => expect(answers).toHaveLength(1));
    act(() => result.current.navigate("/next-page"));
    await waitFor(() => expect(answers).toHaveLength(2));

    await act(async () =>
      answers[0]({
        ok: true,
        status: 200,
        json: async () => ({ username: "older" })
      })
    );
    expect(result.current.checked).toBe(false);

    await act(async () =>
      answers[1]({
        ok: true,
        status: 200,
        json: async () => ({ username: "newer" })
      })
    );
    expect(result.current.checked).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe("useAuth keeps the session in step while the page stays open", () => {
  const EVERY_TWO_MINUTES = 2 * 60 * 1000;
  const verifyReply = (status, extra = {}) => ({
    ok: status < 400,
    status,
    json: async () => ({
      username: "player1",
      email: "player1@example.test",
      verified: true,
      chatBan: false,
      gameBan: false,
      role: "user",
      ...extra
    })
  });

  // The page loads signed in, then two minutes pass and the server answers `later`.
  const afterTwoMinutes = async (later) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(verifyReply(200))
      .mockResolvedValue(later);
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(EVERY_TWO_MINUTES));
    return fetchMock;
  };

  beforeEach(() => {
    signIn();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("asks the server again after two minutes and shows a ban that began meanwhile", async () => {
    const fetchMock = await afterTwoMinutes(
      verifyReply(200, { gameBan: true })
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.getState().user.gameBan).toBe(true);
  });

  it("signs the player out when the server says the session has ended", async () => {
    await afterTwoMinutes(verifyReply(401));

    expect(store.getState().user.username).toBeUndefined();
  });

  it("keeps the player signed in when the check fails for another reason", async () => {
    await afterTwoMinutes(verifyReply(503));

    expect(store.getState().user.username).toBe("player1");
  });

  it("does not ask again for a visitor who is not signed in", async () => {
    store.dispatch({ type: "user/logout" });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const fetchMock = vi.fn().mockResolvedValue(verifyReply(401));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(EVERY_TWO_MINUTES * 3));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("useAuth and who is signed in", () => {
  const reply = (status) => ({
    ok: status < 400,
    status,
    json: async () => ({ username: "player1" })
  });

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("stays signed in when an earlier check is refused after a newer one succeeded", async () => {
    signIn();
    const answers = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise((resolve) => answers.push(resolve)))
    );
    const { result } = renderHook(
      () => ({ checked: useAuth(), navigate: useNavigate() }),
      { wrapper }
    );
    await waitFor(() => expect(answers).toHaveLength(1));
    act(() => result.current.navigate("/next-page"));
    await waitFor(() => expect(answers).toHaveLength(2));

    await act(async () => answers[1](reply(200)));
    await act(async () => answers[0](reply(401)));

    expect(store.getState().user.username).toBe("player1");
  });

  it("starts checking every two minutes once a visitor signs in", async () => {
    store.dispatch({ type: "user/logout" });
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    // Refused while a visitor, accepted once signed in.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply(401))
      .mockResolvedValue(reply(200));
    vi.stubGlobal("fetch", fetchMock);
    renderHook(() => useAuth(), { wrapper });
    await act(() => vi.advanceTimersByTimeAsync(0));

    act(() => {
      signIn();
    });
    await act(() => vi.advanceTimersByTimeAsync(2 * 60 * 1000));

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

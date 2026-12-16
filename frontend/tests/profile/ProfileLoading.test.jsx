import React from "react";
import {
  act,
  render,
  screen,
  fireEvent,
  renderHook,
  waitFor
} from "@testing-library/react";
import { vi, describe, it, beforeEach, expect } from "vitest";
import "@testing-library/jest-dom";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import Profile from "../../src/components/profilepage/Profile.tsx";
import { useProfile } from "../../src/components/profilepage/useProfile";
import { setError } from "../../src/redux/errorSlice";
import { Provider } from "react-redux";
import store from "../../src/redux/store";

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

const mockProfileData = {
  username: "testuser",
  currency: 100,
  profilePicture: "avatar.jpg",
  role: "user",
  gameBan: false,
  chatBan: false,
  friends: [{ username: "friend1", profilePicture: "f1.jpg" }],
  isFriend: false,
  requestSent: false,
  requestReceived: false,
  classicStats: {
    score: 50,
    winRate: 0.5,
    wonMatches: 10,
    totalMatches: 20,
    correctRate: 0.8,
    correctAnswer: 16,
    totalAnswer: 20
  },
  knowledgeStats: {
    score: 60,
    winRate: 0.6,
    wonMatches: 12,
    totalMatches: 20,
    correctRate: 0.75,
    correctAnswer: 15,
    totalAnswer: 20
  }
};

const renderWithRoute = (path) => {
  window.history.pushState({}, "Profile Test", path);
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/profile/:username" element={<Profile />} />
          <Route path="/profile" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
};

beforeEach(() => {
  vi.resetAllMocks();
  global.fetch = vi.fn();
});

describe("Profile load failures", () => {
  beforeEach(() => {
    store.dispatch({
      type: "user/setUser",
      payload: { username: "currentUser", role: "user" }
    });
  });

  it("says the profile could not be loaded after a server error", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ message: "Server error" })
    });

    renderWithRoute("/profile/testuser");

    expect(
      await screen.findByText("Could not load this profile")
    ).toBeInTheDocument();
  });

  it("says the profile could not be loaded when the network fails", async () => {
    global.fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    renderWithRoute("/profile/testuser");

    expect(
      await screen.findByText("Could not load this profile")
    ).toBeInTheDocument();
  });

  it("says the profile was not found after a 404", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ message: "Profile not found" })
    });

    renderWithRoute("/profile/nobody");

    expect(await screen.findByText("Profile not found")).toBeInTheDocument();
  });

  it("drops the previous profile when the next one fails to load", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockProfileData)
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ message: "Server error" })
      });

    window.history.pushState({}, "Profile Test", "/profile/testuser");
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/profile/testuser"]}>
          <Routes>
            <Route path="/profile/:username" element={<Profile />} />
          </Routes>
          <Link to="/profile/other">other</Link>
        </MemoryRouter>
      </Provider>
    );
    await screen.findByText("testuser's Profile");

    fireEvent.click(screen.getByText("other"));

    expect(
      await screen.findByText("Could not load this profile")
    ).toBeInTheDocument();
    expect(screen.queryByText("testuser's Profile")).not.toBeInTheDocument();
  });
});

describe("Profile when the route changes while a request is in flight", () => {
  beforeEach(() => {
    store.dispatch({
      type: "user/setUser",
      payload: { username: "currentUser", role: "user" }
    });
  });

  // Each call to fetch waits until its own `settle` is called.
  const slowProfiles = () => {
    const settle = {};
    global.fetch.mockImplementation(
      (url) =>
        new Promise((resolve) => {
          const name = url.split("/").pop();
          settle[name] = () =>
            resolve({
              ok: true,
              json: () =>
                Promise.resolve({ ...mockProfileData, username: name })
            });
        })
    );
    return settle;
  };

  const renderWithLink = () =>
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/profile/alice"]}>
          <Routes>
            <Route path="/profile/:username" element={<Profile />} />
          </Routes>
          <Link to="/profile/bob">bob</Link>
        </MemoryRouter>
      </Provider>
    );

  it("keeps the newer profile when the older reply arrives last", async () => {
    const settle = slowProfiles();
    renderWithLink();
    await waitFor(() => expect(settle.alice).toBeDefined());
    fireEvent.click(screen.getByText("bob"));
    await waitFor(() => expect(settle.bob).toBeDefined());

    await act(async () => settle.bob());
    await act(async () => settle.alice());

    expect(screen.getByText("bob's Profile")).toBeInTheDocument();
    expect(screen.queryByText("alice's Profile")).not.toBeInTheDocument();
  });

  it("asks for each profile once", async () => {
    const settle = slowProfiles();
    renderWithLink();
    await waitFor(() => expect(settle.alice).toBeDefined());
    await act(async () => settle.alice());

    fireEvent.click(screen.getByText("bob"));
    await waitFor(() => expect(settle.bob).toBeDefined());
    await act(async () => settle.bob());

    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("does not show the old profile while the next one loads", async () => {
    const settle = slowProfiles();
    renderWithLink();
    await waitFor(() => expect(settle.alice).toBeDefined());
    await act(async () => settle.alice());
    await screen.findByText("alice's Profile");

    fireEvent.click(screen.getByText("bob"));

    expect(screen.queryByText("alice's Profile")).not.toBeInTheDocument();
    expect(screen.queryByText("Add Friend")).not.toBeInTheDocument();
  });
});

describe("a profile request that is no longer wanted", () => {
  const answer = (status, body) => ({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body)
  });
  const wrapper = ({ children }) => (
    <Provider store={store}>{children}</Provider>
  );

  it("leaves the newer profile alone when the earlier one fails late", async () => {
    let failAlice;
    global.fetch.mockImplementation((url) =>
      url.endsWith("/alice")
        ? new Promise((resolve) => {
            failAlice = () => resolve(answer(500, {}));
          })
        : Promise.resolve(answer(200, { ...mockProfileData, username: "bob" }))
    );
    const { result, rerender } = renderHook((name) => useProfile(name), {
      initialProps: "alice",
      wrapper
    });
    rerender("bob");
    await waitFor(() => expect(result.current.user?.username).toBe("bob"));

    await act(async () => failAlice());

    expect(result.current.user?.username).toBe("bob");
    expect(result.current.notice).toBeNull();
  });

  it("reports no failed refresh once the page has been left", async () => {
    let failRefresh;
    global.fetch
      .mockResolvedValueOnce(answer(200, mockProfileData))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            failRefresh = () => resolve(answer(500, {}));
          })
      );
    const { result, unmount } = renderHook(() => useProfile("testuser"), {
      wrapper
    });
    await waitFor(() => expect(result.current.user).not.toBeNull());
    let refresh;
    act(() => {
      refresh = result.current.fetchProfile();
    });

    unmount();
    failRefresh();
    await refresh.catch(() => {});

    expect(setError).not.toHaveBeenCalled();
  });
});

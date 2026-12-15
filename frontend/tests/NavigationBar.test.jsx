import { describe, it, beforeEach, afterEach, expect, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import NavigationBar from "../src/components/navigationbar/NavigationBar.tsx";
import store from "../src/redux/store";
import { setUser, logout } from "../src/redux/userSlice";
import React from "react";

function renderWithRoute(path = "/") {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="*" element={<NavigationBar />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

describe("NavigationBar + LoginBar rendering", () => {
  beforeEach(() => {
    store.dispatch(logout());
  });

  it("renders basic nav items when logged out", () => {
    renderWithRoute("/");

    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByText("Help")).toBeInTheDocument();

    expect(screen.queryByText("Profile")).not.toBeInTheDocument();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();

    expect(screen.getByText("Login")).toBeInTheDocument();
    expect(screen.getByText("Sign Up")).toBeInTheDocument();
    expect(screen.queryByText("Welcome,")).not.toBeInTheDocument();
  });

  it("renders full nav and user greeting when logged in", () => {
    store.dispatch(
      setUser({
        username: "testuser",
        isAuthenticated: true,
        isVerified: true,
        isBanned: false,
        role: "user"
      })
    );

    renderWithRoute("/");

    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByText("Profile")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.getByText("Help")).toBeInTheDocument();

    expect(screen.queryByText("Login")).not.toBeInTheDocument();
    expect(screen.queryByText("Sign Up")).not.toBeInTheDocument();

    expect(screen.getByText("Welcome,")).toBeInTheDocument();
    expect(screen.getByText("testuser")).toBeInTheDocument();
  });

  it("does not render navbar on /auth routes", () => {
    renderWithRoute("/auth/login");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByText("Home")).not.toBeInTheDocument();
  });

  it("does not render navbar on /noaccess", () => {
    renderWithRoute("/noaccess");
    expect(screen.queryByText("Home")).not.toBeInTheDocument();
    expect(screen.queryByText("Login")).not.toBeInTheDocument();
  });
});

const ProfilePage = () => <p>Profile of {useParams().name}</p>;

const profiles = (...names) => ({
  ok: true,
  status: 200,
  json: () => Promise.resolve(names.map((username) => ({ username })))
});
const searchedFor = (call) =>
  new URL(call[0], "http://localhost").searchParams.get("query");
const typeInto = (text) =>
  fireEvent.change(screen.getByPlaceholderText("Search for a profile"), {
    target: { value: text }
  });
const pause = (ms = 200) => act(() => vi.advanceTimersByTimeAsync(ms));

// A logged-in navbar with controlled timers and a fetch the test answers.
function useSearchHarness() {
  beforeEach(() => {
    vi.useFakeTimers();
    global.fetch = vi.fn();
    store.dispatch(
      setUser({
        username: "testuser",
        isAuthenticated: true,
        isVerified: true,
        isBanned: false,
        role: "user"
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });
}

describe("NavigationBar profile suggestions", () => {
  useSearchHarness();

  it("sends one request for a burst of typing, after a 200 ms pause", async () => {
    global.fetch.mockResolvedValue(profiles("admin_user"));
    renderWithRoute("/");

    typeInto("a");
    await pause(100);
    typeInto("ad");
    await pause(100);
    typeInto("adm");
    await pause(199);
    expect(global.fetch).not.toHaveBeenCalled();
    await pause(1);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(searchedFor(global.fetch.mock.calls[0])).toBe("adm");
    expect(screen.getByText("admin_user")).toBeInTheDocument();
  });

  it("sends the text as one query value whatever characters it holds", async () => {
    global.fetch.mockResolvedValue(profiles());
    renderWithRoute("/");

    typeInto("a&b=c d");
    await pause();

    expect(searchedFor(global.fetch.mock.calls[0])).toBe("a&b=c d");
  });

  it("cancels the request of an earlier search and ignores its late reply", async () => {
    const replies = [];
    global.fetch.mockImplementation(
      () => new Promise((resolve) => replies.push(resolve))
    );
    renderWithRoute("/");

    typeInto("ab");
    await pause();
    typeInto("abc");
    await pause();
    expect(global.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(global.fetch.mock.calls[1][1].signal.aborted).toBe(false);

    await act(async () => replies[1](profiles("abcdef")));
    await act(async () => replies[0](profiles("abxyz")));

    expect(screen.getByText("abcdef")).toBeInTheDocument();
    expect(screen.queryByText("abxyz")).not.toBeInTheDocument();
  });

  it("hides the suggestions when the text is cleared", async () => {
    global.fetch.mockResolvedValue(profiles("admin_user"));
    renderWithRoute("/");
    typeInto("adm");
    await pause();
    expect(screen.getByText("admin_user")).toBeInTheDocument();

    typeInto("");

    expect(screen.queryByText("admin_user")).not.toBeInTheDocument();
  });
});

describe("NavigationBar profile search by Enter", () => {
  useSearchHarness();

  it("opens the typed name, not the first entry of an older list", async () => {
    global.fetch.mockResolvedValue(profiles("qaplayer1"));
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/"]}>
          <NavigationBar />
          <Routes>
            <Route path="/profile/:name" element={<ProfilePage />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
    typeInto("qaplayer");
    await pause();
    expect(screen.getByText("qaplayer1")).toBeInTheDocument();

    typeInto("qaplayer3");
    fireEvent.submit(
      screen.getByPlaceholderText("Search for a profile").closest("form")
    );

    expect(screen.getByText("Profile of qaplayer3")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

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
import { MemoryRouter, Route, Routes } from "react-router-dom";
import FriendsList from "../../src/components/profilepage/FriendsList.tsx";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { renderList, reply, resetFriendsList } from "./friendsListHarness";

beforeEach(resetFriendsList);

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

describe("FriendsList states", () => {
  it("asks for the lists once, and switching to requests asks nothing", async () => {
    global.fetch = vi.fn(() => reply(200, { mutual: [], incoming: [] }));
    renderList("me");

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Incoming Friend Requests (0)"
      })
    );

    expect(
      await screen.findByText("You have no incoming friend requests.")
    ).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("denies the requests view when the account changes while it is open", async () => {
    global.fetch = vi.fn(() => reply(200, { mutual: [], incoming: [] }));
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/profile/me/friends"]}>
          <Routes>
            <Route
              path="/profile/:username/friends"
              element={<FriendsList />}
            />
            <Route path="/noaccess" element={<p>No access</p>} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Incoming Friend Requests (0)"
      })
    );

    act(() => {
      store.dispatch(setUser({ username: "someoneelse", role: "user" }));
    });

    expect(await screen.findByText("No access")).toBeInTheDocument();
  });

  it("shows no empty text while the list is still loading", async () => {
    global.fetch = vi.fn(() => new Promise(() => {}));
    renderList("me");

    expect(
      await screen.findByRole("heading", { name: /me's Friends/ })
    ).toBeInTheDocument();
    expect(screen.queryByText(/no friends yet/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Could not load the friends list.")).toBeNull();
  });

  it("tells the owner they have no friends yet", async () => {
    global.fetch = vi.fn(() => reply(200, { mutual: [], incoming: [] }));
    renderList("me");

    expect(await screen.findByText("No friends yet")).toBeInTheDocument();
  });

  it("leads from an empty friends list to the players on the leaderboard", async () => {
    global.fetch = vi.fn(() => reply(200, { mutual: [], incoming: [] }));
    renderList("me", <Route path="/leaderboard" element={<p>Players</p>} />);

    expect(
      await screen.findByText("Add friends to invite them to a match.")
    ).toBeInTheDocument();
    const next = screen.getByRole("link", { name: "Find players" });
    // the primary button's look, from the one place it has
    expect(next).toHaveClass("action-button", "primary");
    expect(next).toHaveAttribute("href", "/leaderboard");
    fireEvent.click(next);

    expect(screen.getByText("Players")).toBeInTheDocument();
  });

  it("names the other player instead of saying 'You' on their list", async () => {
    global.fetch = vi.fn(() => reply(200, { mutual: [] }));
    renderList("someone");

    expect(
      await screen.findByText("someone has no friends yet.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/You have no/)).not.toBeInTheDocument();
  });

  it("says the list could not be loaded when the request fails, not that it is empty", async () => {
    global.fetch = vi.fn(() => reply(500, { message: "Server error" }));
    renderList("me");

    expect(
      await screen.findByText("Could not load the friends list.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/no friends yet/i)).not.toBeInTheDocument();
  });

  it("tells the owner they have no incoming requests", async () => {
    global.fetch = vi.fn(() => reply(200, { mutual: [], incoming: [] }));
    renderList("me");

    fireEvent.click(
      await screen.findByRole("button", { name: /Incoming Friend Requests/ })
    );

    expect(
      screen.getByRole("heading", {
        name: "You have no incoming friend requests."
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find players" })).toHaveAttribute(
      "href",
      "/leaderboard"
    );
  });

  it("gives each avatar the friend's own name as its text", async () => {
    global.fetch = vi.fn(() =>
      reply(200, { mutual: [{ username: "pal", profilePicture: "" }] })
    );
    renderList("someone");

    expect(await screen.findByRole("img", { name: "pal" })).toBeInTheDocument();
  });

  it("sends one request when Remove Friend is clicked twice", async () => {
    let finish;
    global.fetch = vi.fn((url) =>
      url.endsWith("/all")
        ? reply(200, {
            mutual: [{ username: "pal", profilePicture: "" }],
            incoming: []
          })
        : new Promise((resolve) => {
            finish = () => resolve(reply(200, { message: "Friend removed." }));
          })
    );
    renderList("me");
    const button = await screen.findByRole("button", {
      name: /Remove Friend/
    });

    fireEvent.click(button);
    fireEvent.click(button);

    const removals = global.fetch.mock.calls.filter(([url]) =>
      url.endsWith("/api/friends/me/remove")
    );
    expect(removals).toHaveLength(1);
    finish();
    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Friend removed.")
    );
  });
});

describe("what the player is told after answering a friend request", () => {
  it.each([
    ["Accept", 200, "You are now friends with pal", true],
    ["Decline", 200, "Friend request ignored.", true],
    // A server error's own wording is not for players.
    [
      "Accept",
      500,
      "Unable to accept the friend request: Please try again.",
      false
    ],
    [
      "Decline",
      500,
      "Unable to update the friend list: Please try again.",
      false
    ]
  ])("%s answered %i says %j", async (action, status, message, success) => {
    global.fetch = vi.fn((url) =>
      url.endsWith("/all")
        ? reply(200, {
            mutual: [],
            incoming: [{ username: "pal", profilePicture: "" }]
          })
        : reply(status, { message: "MongoServerError: E11000" })
    );
    renderList("me");
    fireEvent.click(
      await screen.findByRole("button", { name: /Incoming Friend Requests/ })
    );

    fireEvent.click(
      await screen.findByRole("button", { name: new RegExp(action) })
    );

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: message,
        success
      })
    );
  });
});

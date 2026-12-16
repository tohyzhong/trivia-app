import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import { logout, setUser } from "../../src/redux/userSlice";
import { renderList, reply, resetFriendsList } from "./friendsListHarness";

beforeEach(resetFriendsList);

describe("FriendsList after a request", () => {
  const listReply = (url, mutual) =>
    url.endsWith("/all")
      ? reply(200, { mutual, incoming: [] })
      : reply(200, { message: "Friend removed." });

  it("raises no error when the page is left before the answer", async () => {
    let finish;
    let lists = 0;
    global.fetch = vi.fn((url) => {
      if (url.endsWith("/all")) {
        lists += 1;
        return listReply(url, [{ username: "pal", profilePicture: "" }]);
      }
      return new Promise((resolve) => {
        finish = () => resolve(reply(200, { message: "Friend removed." }));
      });
    });
    const { unmount } = renderList("me");
    fireEvent.click(
      await screen.findByRole("button", { name: /Remove Friend/ })
    );

    unmount();
    await act(async () => finish());
    // An error after the answer fails the run, so let the whole answer be handled.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(lists).toBe(2);
  });

  it("keeps the list on screen when refreshing it fails", async () => {
    let lists = 0;
    global.fetch = vi.fn((url) => {
      if (!url.endsWith("/all"))
        return reply(200, { message: "Friend removed." });
      lists += 1;
      return lists === 1
        ? reply(200, {
            mutual: [{ username: "pal", profilePicture: "" }],
            incoming: []
          })
        : reply(500, { message: "Down." });
    });
    renderList("me");

    fireEvent.click(
      await screen.findByRole("button", { name: /Remove Friend/ })
    );

    await waitFor(() => expect(lists).toBe(2));
    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Could not fetch friends"
      )
    );
    expect(screen.queryByText("Could not load the friends list.")).toBeNull();
    expect(screen.getByText("pal")).toBeInTheDocument();
  });

  it("moves the keyboard focus to the page heading once the row is gone", async () => {
    let remaining = [{ username: "pal", profilePicture: "" }];
    global.fetch = vi.fn((url) => {
      const reply_ = listReply(url, remaining);
      if (!url.endsWith("/all")) remaining = [];
      return reply_;
    });
    renderList("me");
    const button = await screen.findByRole("button", { name: /Remove Friend/ });
    button.focus();

    fireEvent.click(button);

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: /me's Friends/ })
      ).toHaveFocus()
    );
  });

  it("dims the Accept and Decline buttons while a request is sent", async () => {
    global.fetch = vi.fn((url) =>
      url.endsWith("/all")
        ? reply(200, {
            mutual: [],
            incoming: [{ username: "pal", profilePicture: "" }]
          })
        : new Promise(() => {})
    );
    renderList("me");
    fireEvent.click(
      await screen.findByRole("button", { name: /Incoming Friend Requests/ })
    );

    fireEvent.click(await screen.findByRole("button", { name: /Accept/ }));

    expect(screen.getByRole("button", { name: /Accept/ })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(screen.getByRole("button", { name: /Decline/ })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  it("shows no request count until the list has loaded", async () => {
    global.fetch = vi.fn(() => new Promise(() => {}));
    renderList("me");

    expect(
      await screen.findByRole("button", { name: "Incoming Friend Requests" })
    ).toBeInTheDocument();
  });

  it("treats the owner's name as the same whatever its case", async () => {
    store.dispatch(setUser({ username: "Me", role: "user", gameBan: false }));
    global.fetch = vi.fn(() => reply(200, { mutual: [], incoming: [] }));
    renderList("me");

    expect(
      await screen.findByText("You have no friends yet.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Incoming Friend Requests/ })
    ).toBeInTheDocument();
  });
});

const cards = (...names) =>
  names.map((username) => ({ username, profilePicture: "" }));

describe("FriendsList requests and what surrounds them", () => {
  it("asks nothing until the signed-in player is known, then asks for their requests too", async () => {
    store.dispatch(logout());
    global.fetch = vi.fn(() =>
      reply(200, { mutual: [], incoming: cards("pal") })
    );
    renderList("me");
    expect(global.fetch).not.toHaveBeenCalled();

    act(() => {
      store.dispatch(setUser({ username: "me", role: "user" }));
    });

    expect(
      await screen.findByRole("button", {
        name: "Incoming Friend Requests (1)"
      })
    ).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
      mutual: true,
      incoming: true
    });
  });

  it("says nothing when the request fails after the player has left the page", async () => {
    let fail;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          fail = () => resolve(reply(500, { message: "Down." }));
        })
    );
    const { unmount } = renderList("me");
    await waitFor(() => expect(fail).toBeDefined());

    unmount();
    await act(async () => fail());

    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("keeps the newer list when the refresh after an earlier removal answers last", async () => {
    const refreshes = [];
    let lists = 0;
    global.fetch = vi.fn((url) => {
      if (!url.endsWith("/all"))
        return reply(200, { message: "Friend removed." });
      lists += 1;
      if (lists === 1)
        return reply(200, { mutual: cards("pal", "mate"), incoming: [] });
      return new Promise((resolve) => {
        refreshes.push((mutual) =>
          resolve(reply(200, { mutual, incoming: [] }))
        );
      });
    });
    renderList("me");
    const remove = () => screen.getAllByRole("button", { name: /Remove/ });
    await screen.findAllByRole("button", { name: /Remove/ });

    fireEvent.click(remove()[0]);
    await waitFor(() => expect(refreshes).toHaveLength(1));
    await waitFor(() =>
      expect(remove()[1]).not.toHaveAttribute("aria-disabled")
    );
    fireEvent.click(remove()[1]);
    await waitFor(() => expect(refreshes).toHaveLength(2));
    await act(async () => refreshes[1]([]));
    await act(async () => refreshes[0](cards("mate")));

    expect(
      await screen.findByText("You have no friends yet.")
    ).toBeInTheDocument();
    expect(screen.queryByText("mate")).not.toBeInTheDocument();
  });
});

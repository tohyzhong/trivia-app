import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameUsers from "../../src/components/game/gamelobby/GameUsers.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const handleLeave = vi.fn();

const renderUsers = (loggedIn) => {
  store.dispatch(setUser({ username: loggedIn, role: "user" }));
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <GameUsers
          lobbyId="L1"
          usernames={{ host1: { ready: false }, guest2: { ready: false } }}
          profilePictures={{}}
          joinRequests={{ waiting3: {} }}
          gameType="coop-classic"
          draft={{ changes: [] }}
          handleLeave={handleLeave}
          host="host1"
        />
      </MemoryRouter>
    </Provider>
  );
};

// A request that stays pending until `finish` is called.
const pendingRequest = () => {
  let finish;
  global.fetch.mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve({ ok: true, json: async () => ({}) });
    })
  );
  return () => finish();
};

const sentTo = (path) =>
  global.fetch.mock.calls.filter(([url]) => url.endsWith(path));

const doubleClick = (button) => {
  fireEvent.click(button);
  fireEvent.click(button);
};

beforeEach(() => {
  global.fetch = vi.fn();
  handleLeave.mockClear();
  store.dispatch({ type: "error/clearError" });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Lobby buttons while a request is in flight", () => {
  it.each([
    ["Ready", "/api/lobby/ready/L1"],
    ["Start", "/api/lobby/startlobby/L1"],
    ["Leave", "/api/lobby/leave/L1"],
    ["Approve", "/api/lobby/approve/L1"]
  ])("send one request when %s is double clicked", async (name, path) => {
    const finish = pendingRequest();
    renderUsers("host1");

    doubleClick(screen.getByRole("button", { name }));
    finish();

    await waitFor(() => expect(sentTo(path)).toHaveLength(1));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("leaves the lobby once for a double click", async () => {
    const finish = pendingRequest();
    renderUsers("host1");

    doubleClick(screen.getByRole("button", { name: "Leave" }));
    finish();

    await waitFor(() => expect(handleLeave).toHaveBeenCalledTimes(1));
  });

  it("does not leave the lobby when the server refuses", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: "Server error" })
    });
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Error leaving lobby.")
    );
    expect(handleLeave).not.toHaveBeenCalled();
  });

  it("leaves the lobby screen when the server says the player is already out", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({
        message: "Lobby not found or player not in lobby."
      })
    });
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));

    await waitFor(() => expect(handleLeave).toHaveBeenCalledTimes(1));
    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("accepts another click once the request has finished", async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    renderUsers("host1");
    const ready = screen.getByRole("button", { name: "Ready" });

    fireEvent.click(ready);
    await waitFor(() => expect(ready).not.toBeDisabled());
    fireEvent.click(ready);

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  });
});

describe("Start button", () => {
  it("is shown to the host only", () => {
    renderUsers("guest2");

    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("shows the server's reason when the lobby cannot start", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: "Everyone must be ready." })
    });
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Start" }));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Everyone must be ready."
      )
    );
  });
});

describe("Removing a player", () => {
  it("asks first, and sends nothing when the host cancels", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Kick" }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("guest2"));
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("kicks once when the host confirms and double clicks", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const finish = pendingRequest();
    renderUsers("host1");

    doubleClick(screen.getByRole("button", { name: "Kick" }));
    finish();

    await waitFor(() => expect(sentTo("/api/lobby/kick/L1")).toHaveLength(1));
    const [, options] = sentTo("/api/lobby/kick/L1")[0];
    expect(JSON.parse(options.body)).toEqual({
      usernameToKick: "guest2",
      isRejection: false
    });
  });

  it("rejects a join request without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
      usernameToKick: "waiting3",
      isRejection: true
    });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("shows the reason when the player is already gone", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    global.fetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ message: "Player is not in the lobby." })
    });
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Kick" }));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Player is not in the lobby."
      )
    );
    expect(store.getState().error.success).toBe(false);
  });
});

describe("Copy link", () => {
  const copyWith = (writeText) => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true
    });
    renderUsers("host1");
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  };

  it("copies the join link and says so once the copy happened", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    copyWith(writeText);

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: "Invite Link Copied!",
        success: true
      })
    );
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/play/join/L1`
    );
  });

  it("says the copy failed when the browser refuses it", async () => {
    copyWith(vi.fn().mockRejectedValue(new Error("denied")));

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: "Could not copy the invite link.",
        success: false
      })
    );
  });
});

describe("Reject", () => {
  it("shows the server's reason when the rejection fails", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: "Unauthorized or user not found." })
    });
    renderUsers("host1");

    fireEvent.click(screen.getByRole("button", { name: "Reject" }));

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: "Unauthorized or user not found.",
        success: false
      })
    );
  });
});

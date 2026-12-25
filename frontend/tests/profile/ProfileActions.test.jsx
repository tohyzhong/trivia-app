import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Profile from "../../src/components/profilepage/Profile.tsx";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";

const reply = (status, body) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

const stats = {
  score: 1,
  winRate: 0,
  wonMatches: 0,
  totalMatches: 0,
  correctRate: 0,
  correctAnswer: 0,
  totalAnswer: 0
};
const profile = (extra = {}) => ({
  username: "other",
  currency: 0,
  profilePicture: "",
  role: "user",
  friends: [],
  isFriend: false,
  requestSent: false,
  requestReceived: false,
  classicStats: stats,
  knowledgeStats: stats,
  ...extra
});

// The first call loads the profile; later calls are the action under test and its refetch.
const stubFetch = (loaded, action) => {
  global.fetch = vi.fn((url) => {
    if (url.endsWith("/api/shop/cosmetics"))
      return reply(200, { items: [], owned: [], equipped: {}, currency: 0 });
    return /\/api\/profile\/other$/.test(url)
      ? reply(200, loaded)
      : action(url);
  });
};

const renderProfile = async () => {
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/profile/other"]}>
        <Routes>
          <Route path="/profile/:username" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  await screen.findByText("other's Profile");
};

beforeEach(() => {
  store.dispatch(clearError());
  store.dispatch(setUser({ username: "me", role: "user", gameBan: false }));
});

describe("Profile report button", () => {
  it("is disabled while the report is sent, so a second click cannot send it again", async () => {
    let finish;
    stubFetch(
      profile(),
      () =>
        new Promise((resolve) => {
          finish = () => resolve(reply(200, { message: "ok" }));
        })
    );
    await renderProfile();
    const button = screen.getByRole("button", { name: /Report Username/ });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-disabled", "true");
    const reports = global.fetch.mock.calls.filter(([url]) =>
      url.endsWith("/api/profile/report")
    );
    expect(reports).toHaveLength(1);
    finish();
    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
    expect(store.getState().error.errorMessage).toBe(
      "User reported successfully."
    );
  });
});

describe("a profile action the server breaks on", () => {
  const INTERNAL = "E11000 duplicate key error";

  it.each([
    ["friend request", /Add Friend/, "Failed to add friend: "],
    ["report", /Report Username/, "Failed to report user: "]
  ])(
    "does not show the server's own words for a failed %s",
    async (_, name, start) => {
      stubFetch(profile(), () => reply(500, { message: INTERNAL }));
      await renderProfile();
      const button = screen.getByRole("button", { name });

      fireEvent.click(button);
      await waitFor(() =>
        expect(store.getState().error.errorMessage).toContain(start)
      );
      await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));

      const shown = store.getState().error.errorMessage;
      expect(shown).not.toContain(INTERNAL);
      expect(shown.slice(start.length)).not.toBe("");
      // Nothing changed, so the profile is not loaded again.
      expect(
        global.fetch.mock.calls.filter(([url]) =>
          /\/api\/profile\/other$/.test(url)
        )
      ).toHaveLength(1);
    }
  );
});

describe("Profile friend buttons", () => {
  it("sends one friend request for a double click", async () => {
    let finish;
    stubFetch(
      profile(),
      () =>
        new Promise((resolve) => {
          finish = () => resolve(reply(200, { message: "Request sent." }));
        })
    );
    await renderProfile();
    const button = screen.getByRole("button", { name: /Add Friend/ });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-disabled", "true");
    const adds = global.fetch.mock.calls.filter(([url]) =>
      url.endsWith("/api/friends/me/add")
    );
    expect(adds).toHaveLength(1);
    finish();
    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Request sent.")
    );
  });

  it("shows the server's reason when the friend request fails", async () => {
    stubFetch(profile(), () =>
      reply(409, { message: "Friend request already sent." })
    );
    await renderProfile();

    fireEvent.click(screen.getByRole("button", { name: /Add Friend/ }));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Failed to add friend: Friend request already sent."
      )
    );
  });

  it("keeps the profile on screen when refreshing it after a friend request fails", async () => {
    let profileCalls = 0;
    global.fetch = vi.fn((url) => {
      if (!/\/api\/profile\/other$/.test(url))
        return reply(200, { message: "Request sent." });
      profileCalls += 1;
      return profileCalls === 1
        ? reply(200, profile())
        : reply(500, { message: "Down." });
    });
    await renderProfile();

    fireEvent.click(screen.getByRole("button", { name: /Add Friend/ }));

    await waitFor(() => expect(profileCalls).toBe(2));
    await waitFor(() =>
      expect(store.getState().error.errorMessage).toMatch(
        /Could not refresh the profile/
      )
    );
    expect(screen.getByText("other's Profile")).toBeInTheDocument();
  });

  it("refreshes the profile after a friend request the server answers without a body", async () => {
    global.fetch = vi.fn((url) =>
      /\/api\/profile\/other$/.test(url)
        ? reply(200, profile())
        : Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.reject(new Error("no body")),
            clone: () => ({ text: () => Promise.resolve("") })
          })
    );
    await renderProfile();

    fireEvent.click(screen.getByRole("button", { name: /Add Friend/ }));

    await waitFor(() =>
      expect(
        global.fetch.mock.calls.filter(([url]) =>
          /\/api\/profile\/other$/.test(url)
        )
      ).toHaveLength(2)
    );
    expect(store.getState().error.success).toBe(true);
    expect(store.getState().error.errorMessage).toBeTruthy();
  });

  it("treats the viewer's own name as the same whatever its case", async () => {
    store.dispatch(setUser({ username: "Other", role: "user" }));
    stubFetch(profile(), () => reply(200, {}));
    await renderProfile();

    expect(
      screen.queryByRole("button", { name: /Add Friend/ })
    ).not.toBeInTheDocument();
  });
});

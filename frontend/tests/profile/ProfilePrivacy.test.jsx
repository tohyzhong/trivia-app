import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { vi, describe, it, beforeEach, expect } from "vitest";
import "@testing-library/jest-dom";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Profile from "../../src/components/profilepage/Profile.tsx";
import { Provider } from "react-redux";
import store from "../../src/redux/store";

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

describe("Profile component privacy", () => {
  describe("Private fields left out for an ordinary viewer", () => {
    it("shows no role badge and treats the profile as visible", async () => {
      store.dispatch({
        type: "user/setUser",
        payload: { username: "currentUser", role: "user" }
      });
      const {
        role: _role,
        gameBan: _gameBan,
        ...publicProfile
      } = mockProfileData;
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(publicProfile)
      });

      renderWithRoute("/profile/testuser");

      await waitFor(() =>
        expect(screen.getByText("testuser's Profile")).toBeInTheDocument()
      );
      expect(screen.queryByText(/User$/)).not.toBeInTheDocument();
      expect(screen.getByText("Report Username")).toBeInTheDocument();
    });
  });

  describe("Banned player's profile", () => {
    const banned = { ...mockProfileData, username: "banned1", gameBan: true };

    it.each(["admin", "superadmin"])(
      "gives a %s the profile and its Manage link",
      async (role) => {
        store.dispatch({
          type: "user/setUser",
          payload: { username: "staffer", role }
        });
        global.fetch.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(banned)
        });

        renderWithRoute("/profile/banned1");

        await waitFor(() =>
          expect(screen.getByText("banned1's Profile")).toBeInTheDocument()
        );
        expect(screen.getByText("Manage User")).toBeInTheDocument();
      }
    );

    it("tells an ordinary player the user is banned", async () => {
      store.dispatch({
        type: "user/setUser",
        payload: { username: "currentUser", role: "user" }
      });
      global.fetch.mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: () => Promise.resolve({ message: "User is banned" })
      });

      renderWithRoute("/profile/banned1");

      await waitFor(() =>
        expect(screen.getByText("User is banned")).toBeInTheDocument()
      );
      expect(screen.queryByText("banned1's Profile")).not.toBeInTheDocument();
    });
  });
});

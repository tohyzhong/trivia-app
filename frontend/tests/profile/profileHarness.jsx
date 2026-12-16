import React from "react";
import { render } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Profile from "../../src/components/profilepage/Profile.tsx";
import { Provider } from "react-redux";
import store from "../../src/redux/store";

export const mockProfileData = {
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

export const renderWithRoute = (path) => {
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

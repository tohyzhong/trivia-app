import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import ManageUsers from "../../src/components/profilepage/ManageUser.tsx";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import React from "react";
import { vi } from "vitest";

// User being managed
export const mockProfileData = {
  username: "testuser",
  email: "test@example.com",
  role: "user",
  verified: true,
  chatBan: false,
  gameBan: false
};

export function renderWithRoute(path) {
  window.history.pushState({}, "", path);
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/manage/:username" element={<ManageUsers />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

export function signIn(username, email, role) {
  store.dispatch(
    setUser({
      username,
      email,
      verified: true,
      chatBan: false,
      gameBan: false,
      role
    })
  );
}

// Bans and role changes carry a fresh authenticator code, typed into one field.
export const CODE = "287082";
export const enterCode = async () =>
  fireEvent.change(await screen.findByLabelText("Authenticator code"), {
    target: { value: CODE }
  });

export const resetProfileFetch = () => {
  vi.clearAllMocks();
  global.fetch = vi.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(mockProfileData)
    })
  );
};

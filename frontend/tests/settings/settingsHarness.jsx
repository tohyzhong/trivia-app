import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { vi } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import Settings from "../../src/components/settingspage/Settings.tsx";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { useCooldown } from "../../src/hooks/useCooldown";

export const renderComponent = () => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    </Provider>
  );
};

export const profileReply = () => ({
  ok: true,
  json: () =>
    Promise.resolve({
      username: "testuser",
      email: "test@example.com",
      verified: true,
      chatBan: false,
      gameBan: false,
      profilePicture: ""
    })
});

// The account buttons stay disabled until the current password is typed.
export const typePassword = () =>
  fireEvent.change(screen.getByLabelText(/Current Password/i), {
    target: { value: "Hunter2hunter2" }
  });

export const setUpSettings = (triggerCooldown) => {
  vi.resetAllMocks();
  localStorage.clear();
  useCooldown.mockReturnValue({
    remaining: 0,
    triggerCooldown: triggerCooldown
  });

  vi.stubGlobal(
    "fetch",
    vi.fn((url) => {
      if (url.includes("/api/profile/")) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              username: "testuser",
              email: "test@example.com",
              verified: true,
              chatBan: false,
              gameBan: false,
              profilePicture: ""
            })
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    })
  );
};

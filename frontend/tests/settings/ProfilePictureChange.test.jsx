import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import Settings from "../../src/components/settingspage/Settings.tsx";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { useCooldown } from "../../src/hooks/useCooldown";

const mockDispatch = vi.fn();
const mockTriggerCooldown = vi.fn();

vi.mock("react-redux", async () => {
  const actual = await vi.importActual("react-redux");
  return {
    ...actual,
    useDispatch: () => mockDispatch,
    useSelector: vi.fn((selector) =>
      selector({
        user: {
          username: "testuser",
          isVerified: false,
          isLoggedIn: true
        },
        error: { errorMessage: null, success: false }
      })
    )
  };
});

vi.mock("../../src/hooks/useCooldown", () => ({
  useCooldown: vi.fn()
}));

const renderComponent = () => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    </Provider>
  );
};

describe("Settings profile picture change", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    useCooldown.mockReturnValue({
      remaining: 0,
      triggerCooldown: mockTriggerCooldown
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
  });

  it("names the URL input by its label and describes it with the hint", async () => {
    renderComponent();

    const input = await screen.findByRole("textbox", {
      name: "New Profile Picture URL"
    });

    expect(input).toHaveAccessibleDescription(
      "An https image address on one of: i.imgur.com, " +
        "avatars.githubusercontent.com, lh3.googleusercontent.com, " +
        "upload.wikimedia.org, cdn.discordapp.com, media.discordapp.net, " +
        "images.unsplash.com (up to 300 characters)."
    );
  });

  it("shows the server's reason and names the allowed hosts in the hint", async () => {
    global.Image = class {
      set src(_url) {
        setTimeout(() => this.onload?.(), 0);
      }
    };
    global.fetch
      .mockResolvedValueOnce({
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
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () =>
          Promise.resolve({
            message: "Profile picture must be an https image address."
          })
      });
    renderComponent();
    const input = await screen.findByPlaceholderText(
      /Enter new profile picture URL/i
    );
    expect(screen.getByText(/i\.imgur\.com/)).toBeInTheDocument();

    fireEvent.change(input, {
      target: { value: "https://evil.example/a.png" }
    });
    await screen.findByAltText("Preview");
    fireEvent.click(screen.getByText(/Update Profile Picture/i));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: "Profile picture must be an https image address.",
          success: false
        }
      });
    });
  });
});

import { screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import {
  renderComponent,
  profileReply,
  setUpSettings
} from "./settingsHarness";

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

beforeEach(() => setUpSettings(mockTriggerCooldown));

describe("Settings Profile Fetch", () => {
  it("renders warning for unverified users", async () => {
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
                verified: false,
                chatBan: false,
                gameBan: false,
                profilePicture: ""
              })
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      })
    );

    renderComponent();

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage:
            "Your account is not verified. Please check your email to verify your account.",
          success: false
        }
      });
      expect(screen.getByText("Verify")).toBeInTheDocument();
    });
  });

  it("handles profile fetch failure", async () => {
    global.fetch.mockRejectedValueOnce(new Error("Network error"));
    renderComponent();
    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: expect.stringContaining("Could not load"),
          success: false
        }
      });
    });
  });
});

describe("Settings Profile Picture", () => {
  it("submits profile picture update successfully", async () => {
    global.Image = class {
      constructor() {
        this.onload = null;
        this.onerror = null;
      }

      set src(_url) {
        if (this.onload) {
          setTimeout(() => this.onload(), 0);
        }
      }
    };

    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({})
    });

    renderComponent();

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText(/Enter new profile picture URL/i)
      ).toBeInTheDocument();
    });

    fireEvent.change(
      screen.getByPlaceholderText(/Enter new profile picture URL/i),
      {
        target: {
          value:
            "https://www.dictionary.com/e/wp-content/uploads/2018/03/thisisfine-1.jpg"
        }
      }
    );

    await waitFor(() => {
      const preview = screen.getByAltText("Preview");
      expect(preview).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/Update Profile Picture/i));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: "Profile picture updated successfully!",
          success: true
        }
      });
    });
  });

  it("invalid profile picture", async () => {
    global.Image = class {
      constructor() {
        this.onload = null;
        this.onerror = null;
      }

      set src(_url) {
        if (this.onerror) {
          setTimeout(() => this.onerror(), 0);
        }
      }
    };

    renderComponent();
    await screen.findByPlaceholderText(/Enter new profile picture URL/i);

    fireEvent.change(
      screen.getByPlaceholderText(/Enter new profile picture URL/i),
      { target: { value: "fail" } }
    );

    await screen.findByText(/Could not load image/);

    fireEvent.click(screen.getByText(/Update Profile Picture/i));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: expect.objectContaining({
          errorMessage: "Please enter a valid image URL",
          success: false
        })
      });
    });
  });

  it("handles failed profile picture update from server", async () => {
    global.Image = class {
      constructor() {
        this.onload = null;
        this.onerror = null;
      }

      set src(_url) {
        if (this.onload) {
          setTimeout(() => this.onload(), 0);
        }
      }
    };

    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ error: "Update failed on server" })
    });

    renderComponent();

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText(/Enter new profile picture URL/i)
      ).toBeInTheDocument();
    });

    fireEvent.change(
      screen.getByPlaceholderText(/Enter new profile picture URL/i),
      { target: { value: "test.jpg" } }
    );

    await waitFor(() => {
      const preview = screen.getByAltText("Preview");
      expect(preview).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText(/Update Profile Picture/i));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: "Error updating profile picture",
          success: false
        }
      });
    });
  });
});

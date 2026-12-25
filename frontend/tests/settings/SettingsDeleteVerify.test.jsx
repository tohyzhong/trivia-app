import { screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import { useCooldown } from "../../src/hooks/useCooldown";
import {
  renderComponent,
  profileReply,
  typePassword,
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
        error: { errorMessage: null, success: false },
        displaySettings: { cosmeticEffects: "full" }
      })
    )
  };
});

vi.mock("../../src/hooks/useCooldown", () => ({
  useCooldown: vi.fn()
}));

beforeEach(() => setUpSettings(mockTriggerCooldown));

describe("Settings Delete Account", () => {
  it("handles failed delete account request", async () => {
    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({})
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Delete Account/i)).toBeInTheDocument();
    });

    typePassword();
    fireEvent.click(screen.getByText(/Delete Account/i));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: "Error deleting account",
          success: false
        }
      });
    });
  });

  it("handles successful delete account request", async () => {
    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({})
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Delete Account/i)).toBeInTheDocument();
    });

    typePassword();
    fireEvent.click(screen.getByText(/Delete Account/i));

    await waitFor(() => {
      expect(mockTriggerCooldown).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: "Please check your email to confirm account deletion.",
          success: true
        }
      });
    });
  });

  it("prevents delete account during cooldown", async () => {
    useCooldown.mockReturnValue({
      remaining: 30, // This value does not matter, the timer in this Unit Test does not actually work, to test timer check UseCooldown
      triggerCooldown: mockTriggerCooldown
    });

    global.fetch.mockResolvedValueOnce({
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

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Delet/i)).toBeInTheDocument();
    });

    const button = screen.getByText(/Delet/i);
    expect(button).toBeDisabled();
  });
});

describe("Settings Verification Email", () => {
  it("sends verification email and triggers cooldown", async () => {
    global.fetch
      .mockResolvedValueOnce({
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
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({})
      });

    renderComponent();
    await waitFor(() => {
      expect(screen.getByText("Verify")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Verify"));

    await waitFor(() => {
      expect(mockTriggerCooldown).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage:
            "Your account is not verified. Please check your email to verify your account.",
          success: false
        }
      });
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage:
            "Verification email sent! Please check your email to verify your account.",
          success: true
        }
      });
    });
  });

  it("handles verification email failure", async () => {
    global.fetch
      .mockResolvedValueOnce({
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
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({})
      });

    renderComponent();
    await waitFor(() => {
      expect(screen.getByText("Verify")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Verify"));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage:
            "Your account is not verified. Please check your email to verify your account.",
          success: false
        }
      });
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: "Error sending verification email",
          success: false
        }
      });
    });
  });

  it("prevents verification email during cooldown", async () => {
    useCooldown.mockReturnValue({
      remaining: 30, // This value does not matter, the timer in this Unit Test does not actually work, to test timer check UseCooldown
      triggerCooldown: mockTriggerCooldown
    });

    global.fetch.mockResolvedValueOnce({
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

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/verify|resend/i)).toBeInTheDocument();
    });

    const button = screen.getByText(/verify|resend/i);
    expect(button).toBeDisabled();
  });
});

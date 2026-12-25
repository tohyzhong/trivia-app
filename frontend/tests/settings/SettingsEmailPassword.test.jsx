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

describe("Settings Password Reset", () => {
  it("submits reset request successfully", async () => {
    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({})
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Request Password Reset/i)).toBeInTheDocument();
    });

    typePassword();
    fireEvent.click(screen.getByText(/Request Password Reset/i));

    await waitFor(() => {
      expect(mockTriggerCooldown).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage:
            "Password reset request sent! Please check your email for further instructions.",
          success: true
        }
      });
      expect(mockTriggerCooldown).toHaveBeenCalled();
    });
  });

  it("handles failed password reset", async () => {
    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({})
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Request Password Reset/i)).toBeInTheDocument();
    });

    typePassword();
    fireEvent.click(screen.getByText(/Request Password Reset/i));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: expect.objectContaining({
          errorMessage: "Error sending password reset request",
          success: false
        })
      });
    });
  });

  it("prevents password reset during cooldown", async () => {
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
      expect(
        screen.getByRole("button", { name: "Choose a photo" })
      ).toBeInTheDocument();
    });

    const button = screen.getByRole("button", { name: /Password/i });
    expect(button).toBeDisabled();
  });
});

describe("Settings Email Change", () => {
  it("handles successful email change", async () => {
    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({})
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Email Change/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText(/Enter new email/i), {
      target: { value: "new@example.com" }
    });
    typePassword();
    fireEvent.click(screen.getByText(/Email Change/i));

    await waitFor(() => {
      expect(mockTriggerCooldown).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage:
            "Email change request sent! Please check your new email to verify the change.",
          success: true
        }
      });
      expect(mockTriggerCooldown).toHaveBeenCalled();
    });
  });

  it("handles failed email change", async () => {
    global.fetch.mockResolvedValueOnce(profileReply()).mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({})
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/Email Change/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText(/Enter new email/i), {
      target: { value: "bad@fail.com" }
    });
    typePassword();
    fireEvent.click(screen.getByText(/Email Change/i));

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith({
        type: "error/setError",
        payload: {
          errorMessage: "Error changing email",
          success: false
        }
      });
    });
  });

  it("prevents email change during cooldown", async () => {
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
      expect(
        screen.getByRole("button", { name: "Choose a photo" })
      ).toBeInTheDocument();
    });

    const button = screen.getByText(/Change Email/i);
    expect(button).toBeDisabled();
  });
});

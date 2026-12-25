import { screen, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import { renderComponent, setUpSettings } from "./settingsHarness";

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

describe("Settings Profile Fetch", () => {
  it("offers the Cosmetic effects choice", async () => {
    renderComponent();

    expect(
      await screen.findByRole("radiogroup", { name: "Cosmetic effects" })
    ).toBeInTheDocument();
  });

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

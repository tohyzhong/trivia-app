import { screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { expect, vi } from "vitest";
import {
  mockProfileData,
  renderWithRoute,
  signIn,
  CODE,
  enterCode,
  resetProfileFetch
} from "./manageUserHarness";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

beforeEach(resetProfileFetch);

describe("ManageUsers chat bans", () => {
  it("admin chat bans user", async () => {
    signIn("admin1", "admin@site.com", "admin");

    const adminProfile = {
      ...mockProfileData,
      role: "user"
    };

    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      })
    );

    renderWithRoute("/manage/testuser");

    const input = await screen.findByPlaceholderText(
      /Enter a reason for chat/i
    );
    fireEvent.change(input, { target: { value: "Spamming" } });

    const banBtn = screen.getByText(/Chat Ban/);
    await enterCode();
    fireEvent.click(banBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/chatban"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            bannedUser: "testuser",
            reason: "Spamming",
            unban: false,
            mfaCode: CODE
          }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          }
        })
      );
    });
  });

  it("superadmin chat ban admin", async () => {
    signIn("admin1", "admin@site.com", "superadmin");

    const adminProfile = {
      ...mockProfileData,
      role: "admin"
    };

    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      })
    );

    renderWithRoute("/manage/testuser");

    const input = await screen.findByPlaceholderText(
      /Enter a reason for chat/i
    );
    fireEvent.change(input, { target: { value: "Spamming" } });

    const banBtn = screen.getByText(/Chat Ban/);
    await enterCode();
    fireEvent.click(banBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/chatban"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            bannedUser: "testuser",
            reason: "Spamming",
            unban: false,
            mfaCode: CODE
          }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          }
        })
      );
    });
  });

  it("superadmin chat ban superadmin", async () => {
    signIn("admin1", "admin@site.com", "superadmin");

    const adminProfile = {
      ...mockProfileData,
      role: "superadmin"
    };

    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      })
    );

    renderWithRoute("/manage/testuser");

    const input = await screen.findByPlaceholderText(
      /Enter a reason for chat/i
    );
    fireEvent.change(input, { target: { value: "Spamming" } });

    const banBtn = screen.getByText(/Chat Ban/);
    await enterCode();
    fireEvent.click(banBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/chatban"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            bannedUser: "testuser",
            reason: "Spamming",
            unban: false,
            mfaCode: CODE
          }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          }
        })
      );
    });
  });

  // GAME BAN
});

describe("ManageUsers game bans", () => {
  it("admin game bans user", async () => {
    signIn("admin1", "admin@site.com", "admin");

    const adminProfile = {
      ...mockProfileData,
      role: "user"
    };

    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      })
    );

    renderWithRoute("/manage/testuser");

    const input = await screen.findByPlaceholderText(
      /Enter a reason for game/i
    );
    fireEvent.change(input, { target: { value: "Cheating" } });

    const banBtn = screen.getByText(/Game Ban/);
    await enterCode();
    fireEvent.click(banBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/ban"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            bannedUser: "testuser",
            reason: "Cheating",
            unban: false,
            mfaCode: CODE
          }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          }
        })
      );
    });
  });

  it("superadmin game ban admin", async () => {
    signIn("admin1", "admin@site.com", "superadmin");

    const adminProfile = {
      ...mockProfileData,
      role: "admin"
    };

    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      })
    );

    renderWithRoute("/manage/testuser");

    const input = await screen.findByPlaceholderText(
      /Enter a reason for game/i
    );
    fireEvent.change(input, { target: { value: "Cheating" } });

    const banBtn = screen.getByText(/Game Ban/);
    await enterCode();
    fireEvent.click(banBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/ban"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            bannedUser: "testuser",
            reason: "Cheating",
            unban: false,
            mfaCode: CODE
          }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          }
        })
      );
    });
  });

  it("superadmin game ban superadmin", async () => {
    signIn("admin1", "admin@site.com", "superadmin");

    const adminProfile = {
      ...mockProfileData,
      role: "superadmin"
    };

    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      })
    );

    renderWithRoute("/manage/testuser");

    const input = await screen.findByPlaceholderText(
      /Enter a reason for game/i
    );
    fireEvent.change(input, { target: { value: "Cheating" } });

    const banBtn = screen.getByText(/Game Ban/);
    await enterCode();
    fireEvent.click(banBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/ban"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            bannedUser: "testuser",
            reason: "Cheating",
            unban: false,
            mfaCode: CODE
          }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          }
        })
      );
    });
  });
});

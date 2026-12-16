import { screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { setError } from "../../src/redux/errorSlice";
import { expect, vi } from "vitest";
import {
  mockProfileData,
  renderWithRoute,
  signIn,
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

describe("ManageUsers role-based rendering", () => {
  it("superadmin sees promote for User + chat/game ban", async () => {
    signIn("adminboss", "admin@site.com", "superadmin");

    renderWithRoute("/manage/testuser");

    await waitFor(() => {
      expect(screen.getByText("Promote to Admin")).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText(/Enter a reason for chat/i)
      ).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText(/Enter a reason for game/i)
      ).toBeInTheDocument();
    });
  });

  it("superadmin sees promote/demote for Admin + chat/game ban", async () => {
    signIn("adminboss", "admin@site.com", "superadmin");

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

    await waitFor(() => {
      expect(screen.getByText("Promote to Superadmin")).toBeInTheDocument();
      expect(screen.getByText("Demote to User")).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText(/Enter a reason for chat/i)
      ).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText(/Enter a reason for game/i)
      ).toBeInTheDocument();
    });
  });

  it("admin only sees promote option for user + chat/game ban", async () => {
    signIn("admin1", "admin@site.com", "admin");

    renderWithRoute("/manage/testuser");

    await waitFor(() => {
      expect(screen.getByText("Promote to Admin")).toBeInTheDocument();
      expect(
        screen.queryByText("Promote to Superadmin")
      ).not.toBeInTheDocument();
      expect(screen.queryByText("Demote to User")).not.toBeInTheDocument();
      expect(
        screen.getByPlaceholderText(/Enter a reason for chat/i)
      ).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText(/Enter a reason for game/i)
      ).toBeInTheDocument();
    });
  });

  it("admin sees no promote/demote for admin + no chat/game ban", async () => {
    signIn("adminboss", "admin@site.com", "admin");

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

    await waitFor(() => {
      expect(
        screen.queryByText("Promote to Superadmin")
      ).not.toBeInTheDocument();
      expect(screen.queryByText("Demote to User")).not.toBeInTheDocument();
      expect(
        screen.queryByPlaceholderText(/Enter a reason for chat/i)
      ).not.toBeInTheDocument();
      expect(
        screen.queryByPlaceholderText(/Enter a reason for game/i)
      ).not.toBeInTheDocument();
    });
  });

  it("admin sees no promote/demote for superadmin + no chat/game ban", async () => {
    signIn("adminboss", "admin@site.com", "admin");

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

    await waitFor(() => {
      expect(screen.queryByText("Demote to Admin")).not.toBeInTheDocument();
      expect(screen.queryByText("Demote to User")).not.toBeInTheDocument();
      expect(
        screen.queryByPlaceholderText(/Enter a reason for chat/i)
      ).not.toBeInTheDocument();
      expect(
        screen.queryByPlaceholderText(/Enter a reason for game/i)
      ).not.toBeInTheDocument();
    });
  });
});

describe("ManageUsers unauthorized logic", () => {
  it("redirects if user has no permission", async () => {
    signIn("lowuser", "user@site.com", "user");

    renderWithRoute("/manage/testuser");

    await waitFor(() => {
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Unauthorised attempt.",
        success: false
      });
      expect(mockNavigate).toHaveBeenCalledWith("/profile/testuser");
    });
  });

  it("redirects if managing own account", async () => {
    signIn("testuser", "test@example.com", "admin");

    renderWithRoute("/manage/testuser");

    await waitFor(() => {
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "You cannot manage your own account's status",
        success: false
      });
      expect(mockNavigate).toHaveBeenCalledWith("/profile/testuser");
    });
  });
});

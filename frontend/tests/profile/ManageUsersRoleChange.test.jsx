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

describe("ManageUsers role changes", () => {
  it("calls correct API to promote user", async () => {
    signIn("admin1", "admin@site.com", "admin");

    renderWithRoute("/manage/testuser");

    const btn = await screen.findByText("Promote to Admin");
    await enterCode();
    fireEvent.click(btn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/updaterole/testuser"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ role: "admin", mfaCode: CODE }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          method: "PUT"
        })
      );
    });
  });

  it("calls correct API to promote admin", async () => {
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

    const btn = await screen.findByText("Promote to Superadmin");
    await enterCode();
    fireEvent.click(btn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/updaterole/testuser"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ role: "superadmin", mfaCode: CODE }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          method: "PUT"
        })
      );
    });
  });

  it("calls correct API to demote superadmin", async () => {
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

    const btn = await screen.findByText("Demote to Admin");
    await enterCode();
    fireEvent.click(btn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/updaterole/testuser"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ role: "admin", mfaCode: CODE }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          method: "PUT"
        })
      );
    });
  });

  it("calls correct API to demote admin", async () => {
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

    const btn = await screen.findByText("Demote to User");
    await enterCode();
    fireEvent.click(btn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/profile/updaterole/testuser"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ role: "user", mfaCode: CODE }),
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          method: "PUT"
        })
      );
    });
  });
});

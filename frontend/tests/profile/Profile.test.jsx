import { screen, waitFor } from "@testing-library/react";
import { vi, describe, it, beforeEach, expect } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { mockProfileData, renderWithRoute } from "./profileHarness";

vi.mock("../../src/redux/errorSlice", async () => {
  const actual = await vi.importActual("../../src/redux/errorSlice");
  return {
    ...actual,
    setError: vi.fn((payload) => ({ type: "error/setError", payload }))
  };
});

beforeEach(() => {
  vi.resetAllMocks();
  global.fetch = vi.fn();
});

describe("Profile views of own and by admin", () => {
  describe("Viewing own profile", () => {
    it("renders profile without manage button", async () => {
      store.dispatch(
        setUser({
          username: "testuser",
          email: "testuser@example.com",
          verified: true,
          chatBan: false,
          gameBan: false,
          role: "user"
        })
      );

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockProfileData)
      });

      renderWithRoute("/profile");

      await waitFor(() => {
        expect(screen.getByText("testuser's Profile")).toBeInTheDocument();
      });

      expect(screen.queryByText("Manage User")).not.toBeInTheDocument();
    });
  });

  describe("Admin viewing a user profile", () => {
    beforeEach(() => {
      store.dispatch(
        setUser({
          username: "adminUser",
          email: "adminUser@example.com",
          verified: true,
          chatBan: false,
          gameBan: false,
          role: "admin"
        })
      );
    });

    it("renders manage button", async () => {
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockProfileData)
      });

      renderWithRoute("/profile/testuser");

      await waitFor(() => {
        expect(screen.getByText("testuser's Profile")).toBeInTheDocument();
      });

      expect(screen.getByText("Manage User")).toBeInTheDocument();
      expect(screen.queryByText("Report Username")).not.toBeInTheDocument();
    });
  });

  describe("Admin viewing an admin/superadmin profile", () => {
    beforeEach(() => {
      store.dispatch(
        setUser({
          username: "adminUser",
          email: "adminUser@example.com",
          verified: true,
          chatBan: false,
          gameBan: false,
          role: "admin"
        })
      );
    });

    it("renders report button only (admin)", async () => {
      const adminProfile = {
        ...mockProfileData,
        role: "admin",
        username: "admin2"
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      });

      renderWithRoute("/profile/admin2");

      await waitFor(() => {
        expect(screen.getByText("admin2's Profile")).toBeInTheDocument();
      });

      expect(screen.getByText("Report Username")).toBeInTheDocument();
      expect(screen.queryByText("Manage User")).not.toBeInTheDocument();
    });

    it("renders report button only (superadmin)", async () => {
      const adminProfile = {
        ...mockProfileData,
        role: "superadmin",
        username: "admin2"
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      });

      renderWithRoute("/profile/admin2");

      await waitFor(() => {
        expect(screen.getByText("admin2's Profile")).toBeInTheDocument();
      });

      expect(screen.getByText("Report Username")).toBeInTheDocument();
      expect(screen.queryByText("Manage User")).not.toBeInTheDocument();
    });
  });
});

describe("Profile views by superadmin", () => {
  describe("Superadmin viewing any profile", () => {
    beforeEach(() => {
      store.dispatch({
        type: "user/setUser",
        payload: { username: "superadminUser", role: "superadmin" }
      });
    });

    it("renders manage button (user)", async () => {
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockProfileData)
      });

      renderWithRoute("/profile/testuser");

      await waitFor(() => {
        expect(screen.getByText("testuser's Profile")).toBeInTheDocument();
      });

      expect(screen.getByText("Manage User")).toBeInTheDocument();
    });

    it("renders manage button (admin)", async () => {
      const adminProfile = {
        ...mockProfileData,
        role: "admin",
        username: "testadmin"
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      });

      renderWithRoute("/profile/testadmin");

      await waitFor(() => {
        expect(screen.getByText("testadmin's Profile")).toBeInTheDocument();
      });

      expect(screen.getByText("Manage User")).toBeInTheDocument();
    });

    it("renders manage button (superadmin)", async () => {
      const adminProfile = {
        ...mockProfileData,
        role: "superadmin",
        username: "testsuperadmin"
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(adminProfile)
      });

      renderWithRoute("/profile/testsuperadmin");

      await waitFor(() => {
        expect(
          screen.getByText("testsuperadmin's Profile")
        ).toBeInTheDocument();
      });

      expect(screen.getByText("Manage User")).toBeInTheDocument();
    });
  });
});

import { screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, beforeEach, expect } from "vitest";
import "@testing-library/jest-dom";
import store from "../../src/redux/store";
import { setError } from "../../src/redux/errorSlice";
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

describe("Profile friend actions", () => {
  beforeEach(() => {
    store.dispatch({
      type: "user/setUser",
      payload: { username: "currentUser", role: "user" }
    });
  });

  it("calls remove API on clicking Remove Friend button when friends", async () => {
    const testProfile = {
      ...mockProfileData,
      username: "userA",
      friends: [{ username: "other", profilePicture: "pic.jpg" }],
      isFriend: true,
      requestSent: true,
      requestReceived: true
    };

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(testProfile)
    });

    renderWithRoute("/profile/userA");
    await waitFor(() =>
      expect(screen.getByText("userA's Profile")).toBeInTheDocument()
    );

    const removeBtn = screen.getByText("Remove Friend");
    fireEvent.click(removeBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/friends/currentUser/remove"),
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ friendUsername: "userA" })
        })
      );
    });
  });

  it("calls add API on clicking Confirm Friend Request button", async () => {
    const testProfile = {
      ...mockProfileData,
      username: "userB",
      friends: [],
      requestReceived: true
    };

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(testProfile)
    });

    renderWithRoute("/profile/userB");
    await waitFor(() =>
      expect(screen.getByText("userB's Profile")).toBeInTheDocument()
    );

    const confirmBtn = screen.getByText("Confirm Friend Request");
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/friends/currentUser/add"),
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ friendUsername: "userB" })
        })
      );
    });
  });

  it("calls add API on clicking Add Friend button", async () => {
    const testProfile = {
      ...mockProfileData,
      username: "userC",
      friends: []
    };

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(testProfile)
    });

    renderWithRoute("/profile/userC");
    await waitFor(() =>
      expect(screen.getByText("userC's Profile")).toBeInTheDocument()
    );

    const addBtn = screen.getByText("Add Friend");
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/friends/currentUser/add"),
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ friendUsername: "userC" })
        })
      );
    });
  });

  it("calls remove API on clicking Delete Friend Request button", async () => {
    const testProfile = {
      ...mockProfileData,
      username: "userD",
      friends: [],
      requestSent: true
    };

    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve(testProfile)
    });

    renderWithRoute("/profile/userD");
    await waitFor(() =>
      expect(screen.getByText("userD's Profile")).toBeInTheDocument()
    );

    const deleteRequestBtn = screen.getByText("Delete Friend Request");
    fireEvent.click(deleteRequestBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/api/friends/currentUser/remove"),
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ friendUsername: "userD" })
        })
      );
    });
  });
});

describe("Profile reporting", () => {
  beforeEach(() => {
    store.dispatch({
      type: "user/setUser",
      payload: { username: "someUser", role: "user" }
    });
  });

  it("dispatches setError on success", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockProfileData)
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ message: "Reported" })
      });

    renderWithRoute("/profile/testuser");

    await waitFor(() => {
      expect(screen.getByText("testuser's Profile")).toBeInTheDocument();
    });

    const reportBtn = screen.getByText("Report Username");
    fireEvent.click(reportBtn);

    await waitFor(() => {
      expect(setError).toHaveBeenCalledWith(
        expect.objectContaining({
          errorMessage: "User reported successfully.",
          success: true
        })
      );
    });
  });

  it("dispatches setError on failure", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockProfileData)
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () =>
          Promise.resolve({ message: "Random backend junk message error" })
      });

    renderWithRoute("/profile/testuser");

    await waitFor(() => {
      expect(screen.getByText("testuser's Profile")).toBeInTheDocument();
    });

    const reportBtn = screen.getByText("Report Username");
    fireEvent.click(reportBtn);

    await waitFor(() => {
      expect(setError).toHaveBeenCalledWith(
        expect.objectContaining({
          errorMessage: expect.stringContaining("Failed to report user"),
          success: false
        })
      );
    });
  });
});

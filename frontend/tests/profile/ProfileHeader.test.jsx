import { screen, waitFor } from "@testing-library/react";
import { describe, it, beforeEach, expect, vi } from "vitest";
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
  store.dispatch(
    setUser({
      username: "viewer",
      email: "viewer@example.com",
      verified: true,
      chatBan: false,
      gameBan: false,
      role: "user"
    })
  );
});

const showProfile = async (payload) => {
  global.fetch.mockResolvedValueOnce({
    ok: true,
    json: () => Promise.resolve(payload)
  });
  renderWithRoute("/profile/target");
  await waitFor(() =>
    expect(screen.getByText("target's Profile")).toBeInTheDocument()
  );
};

describe("profile header", () => {
  it("shows the role chip when the payload carries a role", async () => {
    await showProfile({
      ...mockProfileData,
      username: "target",
      role: "admin"
    });
    expect(screen.getByText("🛡️ Admin")).toBeInTheDocument();
  });

  it("shows no role chip when the payload carries no role", async () => {
    const { role: _role, ...noRole } = mockProfileData;
    await showProfile({ ...noRole, username: "target" });
    expect(
      screen.queryByText(/Superadmin|Admin|👤 User/)
    ).not.toBeInTheDocument();
  });

  it("puts Report and Add Friend in the header action row", async () => {
    await showProfile({
      ...mockProfileData,
      username: "target",
      role: "admin"
    });
    expect(
      screen.getByRole("button", { name: "Report Username" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add Friend" })
    ).toBeInTheDocument();
  });

  it("drops the Friends column when there are no friends", async () => {
    await showProfile({ ...mockProfileData, username: "target", friends: [] });
    expect(screen.queryByText("Friends:")).not.toBeInTheDocument();
  });

  it("lists friends when the payload provides them", async () => {
    await showProfile({
      ...mockProfileData,
      username: "target",
      friends: [{ username: "pal", profilePicture: "p.jpg" }]
    });
    expect(screen.getByText("Friends:")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /pal/ })).toBeInTheDocument();
  });
});

import { screen, waitFor, within } from "@testing-library/react";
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
    const actions = document.querySelector(".profile-header-actions");
    expect(actions).not.toBeNull();
    expect(
      within(actions).getByRole("button", { name: "Report Username" })
    ).toBeInTheDocument();
    expect(
      within(actions).getByRole("button", { name: "Add Friend" })
    ).toBeInTheDocument();
  });

  it("keeps the Friends link when there are no friends, with an empty-state line", async () => {
    await showProfile({ ...mockProfileData, username: "target", friends: [] });
    expect(screen.getByRole("link", { name: "Friends:" })).toHaveAttribute(
      "href",
      "/profile/target/friends"
    );
    expect(screen.getByText("No friends yet")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /friend1/ })).toBeNull();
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

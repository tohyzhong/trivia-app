import "@testing-library/jest-dom";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { setError } from "../../src/redux/errorSlice";
import ManageUser from "../../src/components/profilepage/ManageUser.tsx";

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => vi.fn()
}));

vi.mock("../../src/redux/errorSlice", async () => ({
  ...(await vi.importActual("../../src/redux/errorSlice")),
  setError: vi.fn((payload) => ({ type: "error/setError", payload }))
}));

const managed = {
  username: "testuser",
  role: "user",
  verified: true,
  chatBan: false,
  gameBan: false
};

const reply = (status, body) => ({
  ok: status < 400,
  status,
  json: async () => body
});

const sentTo = (path) => fetch.mock.calls.filter(([url]) => url.includes(path));

const open = async () => {
  global.fetch = vi.fn().mockResolvedValue(reply(200, managed));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/manage/testuser"]}>
        <Routes>
          <Route path="/manage/:username" element={<ManageUser />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  await screen.findByText(/Chat Ban testuser/);
};

const codeField = () => screen.getByLabelText("Authenticator code");

describe("Manage User asks for an authenticator code", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.dispatch(
      setUser({
        username: "boss",
        email: "boss@site.com",
        verified: true,
        chatBan: false,
        gameBan: false,
        role: "superadmin"
      })
    );
  });

  it.each([
    ["a role change", "Promote to Admin", "/api/profile/updaterole"],
    ["a chat ban", /Chat Ban testuser/, "/api/profile/chatban"],
    ["a game ban", /Game Ban testuser/, "/api/profile/ban"]
  ])(
    "and sends nothing for %s while the field is empty",
    async (_, button, path) => {
      await open();

      fireEvent.click(screen.getByText(button));

      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Enter your authenticator code first.",
        success: false
      });
      expect(sentTo(path)).toHaveLength(0);
    }
  );

  it("tells the admin that each code works once", async () => {
    await open();

    expect(codeField()).toHaveAttribute(
      "placeholder",
      expect.stringMatching(/each code works once/i)
    );
  });

  it("sends the typed code with a ban, then empties the field so it is not sent twice", async () => {
    await open();
    fireEvent.change(codeField(), { target: { value: "287082" } });
    fireEvent.change(screen.getByPlaceholderText(/reason for game/i), {
      target: { value: "Cheating" }
    });

    fireEvent.click(screen.getByText(/Game Ban testuser/));

    await waitFor(() => expect(sentTo("/api/profile/ban")).toHaveLength(1));
    expect(JSON.parse(sentTo("/api/profile/ban")[0][1].body)).toEqual({
      bannedUser: "testuser",
      reason: "Cheating",
      unban: false,
      mfaCode: "287082"
    });
    await waitFor(() => expect(codeField()).toHaveValue(""));
  });

  it("empties the field after a refused role change too, as the code was spent", async () => {
    await open();
    fetch.mockResolvedValueOnce(
      reply(403, { message: "Unauthorised attempt." })
    );
    fireEvent.change(codeField(), { target: { value: "abcd-efgh-jkmn-pqrs" } });

    fireEvent.click(screen.getByText("Promote to Admin"));

    await waitFor(() =>
      expect(sentTo("/api/profile/updaterole")).toHaveLength(1)
    );
    expect(JSON.parse(sentTo("/api/profile/updaterole")[0][1].body)).toEqual({
      role: "admin",
      mfaCode: "abcd-efgh-jkmn-pqrs"
    });
    await waitFor(() => expect(codeField()).toHaveValue(""));
  });
});

import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  waitFor,
  fireEvent,
  act
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { setError } from "../../src/redux/errorSlice";
import ManageUser from "../../src/components/profilepage/ManageUser.tsx";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => mockNavigate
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

const deferred = () => {
  let settle;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });
  return { promise, settle: (answer) => act(async () => settle(answer)) };
};

const open = async (...replies) => {
  global.fetch = vi.fn().mockResolvedValueOnce(reply(200, managed));
  replies.forEach((next) => global.fetch.mockReturnValueOnce(next));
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
  // Bans and role changes carry a fresh authenticator code.
  fireEvent.change(screen.getByLabelText("Authenticator code"), {
    target: { value: "287082" }
  });
};

describe("Manage User shows what the server holds", () => {
  beforeEach(() => {
    vi.resetAllMocks();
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

  it("shows the ban as applied when the ban was saved but the request failed", async () => {
    await open(
      reply(500, { message: "Could not send the ban email." }),
      reply(200, { ...managed, chatBan: true })
    );
    fireEvent.change(screen.getByPlaceholderText(/reason for chat/i), {
      target: { value: "Spamming" }
    });

    fireEvent.click(screen.getByText(/Chat Ban testuser/));

    expect(await screen.findByText(/Chat Unban testuser/)).toBeInTheDocument();
    expect(setError).toHaveBeenCalledWith({
      errorMessage: "Error chat banning user: Could not send the ban email.",
      success: false
    });
    // The ban reason must not go out as the unban reason.
    expect(screen.getByPlaceholderText(/reason for chat/i)).toHaveValue("");
  });

  it("keeps the admin on the page when the refetch after an action fails", async () => {
    await open(reply(200, { message: "ok" }), reply(500, { message: "Down." }));

    fireEvent.click(screen.getByText(/Game Ban testuser/));

    await waitFor(() =>
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "Error fetching user data: Down.",
        success: false
      })
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("shows both bans when the answers to two refetches arrive out of order", async () => {
    const chatPost = deferred();
    const gamePost = deferred();
    const olderGet = deferred();
    const newerGet = deferred();
    await open(
      chatPost.promise,
      gamePost.promise,
      olderGet.promise,
      newerGet.promise
    );

    fireEvent.click(screen.getByText(/Chat Ban testuser/));
    fireEvent.click(screen.getByText(/Game Ban testuser/));
    await chatPost.settle(reply(200, { message: "ok" }));
    await gamePost.settle(reply(200, { message: "ok" }));
    await newerGet.settle(
      reply(200, { ...managed, chatBan: true, gameBan: true })
    );
    await olderGet.settle(reply(200, { ...managed, chatBan: true }));

    expect(screen.getByText(/Chat Unban testuser/)).toBeInTheDocument();
    expect(screen.getByText(/Game Unban testuser/)).toBeInTheDocument();
  });

  it("sends one role change when the button is clicked twice", async () => {
    const put = deferred();
    await open(put.promise, reply(200, { ...managed, role: "admin" }));

    fireEvent.click(screen.getByText("Promote to Admin"));
    fireEvent.click(screen.getByText("Promote to Admin"));
    await put.settle(reply(200, { message: "Role updated." }));

    const puts = global.fetch.mock.calls.filter(
      ([, init]) => init?.method === "PUT"
    );
    expect(puts).toHaveLength(1);
  });

  it("leaves the page when the first load fails", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(reply(404, { message: "No such user." }));
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/manage/testuser"]}>
          <Routes>
            <Route path="/manage/:username" element={<ManageUser />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/profile"));
  });

  it("shows the game ban as applied after the server confirms it", async () => {
    await open(
      reply(200, { message: "ok" }),
      reply(200, { ...managed, gameBan: true })
    );

    fireEvent.click(screen.getByText(/Game Ban testuser/));

    expect(await screen.findByText(/Game Unban testuser/)).toBeInTheDocument();
  });

  it("refetches the user after a refused role change and shows the server message", async () => {
    await open(
      reply(403, { message: "You cannot change this role." }),
      reply(200, { ...managed, role: "admin" })
    );

    fireEvent.click(screen.getByText("Promote to Admin"));

    await waitFor(() =>
      expect(setError).toHaveBeenCalledWith({
        errorMessage: "You cannot change this role.",
        success: false
      })
    );
    expect(
      await screen.findByText("Promote to Superadmin")
    ).toBeInTheDocument();
  });
});

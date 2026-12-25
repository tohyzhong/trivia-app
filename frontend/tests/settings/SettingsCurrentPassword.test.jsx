import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import Settings from "../../src/components/settingspage/Settings.tsx";
import store from "../../src/redux/store";

const mockDispatch = vi.fn();

vi.mock("react-redux", async () => {
  const actual = await vi.importActual("react-redux");
  return {
    ...actual,
    useDispatch: () => mockDispatch,
    useSelector: vi.fn((selector) =>
      selector({
        user: { username: "testuser", isLoggedIn: true },
        displaySettings: { cosmeticEffects: "full" }
      })
    )
  };
});

vi.mock("../../src/hooks/useCooldown", () => ({
  useCooldown: () => ({ remaining: 0, triggerCooldown: vi.fn() })
}));

const PROFILE = {
  username: "testuser",
  email: "test@example.com",
  verified: true,
  chatBan: false,
  gameBan: false,
  profilePicture: ""
};

const reply = (status, body = {}) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body)
});

const accountRequest = () => {
  const [url, init] = global.fetch.mock.calls[1];
  return { url, body: JSON.parse(init.body) };
};

const passwordField = () => screen.getByLabelText(/Current Password/i);

const shownError = () =>
  mockDispatch.mock.calls
    .map(([action]) => action.payload)
    .find((payload) => payload?.success === false)?.errorMessage;

async function openSettings(accountReply) {
  global.fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(200, PROFILE))
    .mockResolvedValueOnce(accountReply);
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    </Provider>
  );
  await waitFor(() => expect(passwordField()).toBeInTheDocument());
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("the current password on the account requests", () => {
  it.each(["Request Password Reset", "Request Email Change", "Delete Account"])(
    "keeps %s disabled until a password is typed",
    async (button) => {
      await openSettings(reply(200));
      const action = () =>
        screen.getByRole("button", { name: new RegExp(button) });
      expect(action()).toBeDisabled();

      fireEvent.change(passwordField(), { target: { value: "h" } });
      expect(action()).toBeEnabled();

      fireEvent.change(passwordField(), { target: { value: "" } });
      expect(action()).toBeDisabled();
      expect(global.fetch).toHaveBeenCalledTimes(1);
    }
  );

  it.each([
    ["Request Password Reset", "change-password", {}],
    ["Request Email Change", "change-email", { newEmail: "new@example.com" }],
    ["Delete Account", "delete-account", {}]
  ])("%s sends it with the request", async (button, path, extra) => {
    await openSettings(reply(200));
    fireEvent.change(passwordField(), { target: { value: "Hunter2hunter2" } });
    fireEvent.change(screen.getByPlaceholderText(/Enter new email/i), {
      target: { value: extra.newEmail ?? "" }
    });

    fireEvent.click(screen.getByRole("button", { name: new RegExp(button) }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
    expect(accountRequest().url).toMatch(new RegExp(`/api/settings/${path}$`));
    expect(accountRequest().body).toEqual({
      username: "testuser",
      currentPassword: "Hunter2hunter2",
      ...extra
    });
  });

  it("empties the field once a request went through", async () => {
    await openSettings(reply(200));
    fireEvent.change(passwordField(), { target: { value: "Hunter2hunter2" } });

    fireEvent.click(
      screen.getByRole("button", { name: /Request Password Reset/ })
    );

    await waitFor(() => expect(passwordField()).toHaveValue(""));
  });

  it("shows the server's words when the password is refused", async () => {
    await openSettings(
      reply(400, { message: "Current password is incorrect." })
    );
    fireEvent.change(passwordField(), { target: { value: "wrong" } });

    fireEvent.click(screen.getByRole("button", { name: /Delete Account/ }));

    await waitFor(() =>
      expect(shownError()).toBe("Current password is incorrect.")
    );
    expect(passwordField()).toHaveValue("wrong");
  });

  it("keeps the generic message for a server error", async () => {
    await openSettings(reply(500, { error: "Server error" }));
    fireEvent.change(passwordField(), { target: { value: "Hunter2hunter2" } });

    fireEvent.click(screen.getByRole("button", { name: /Delete Account/ }));

    await waitFor(() => expect(shownError()).toBe("Error deleting account"));
  });
});

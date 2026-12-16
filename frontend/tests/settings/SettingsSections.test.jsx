import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import { setUser } from "../../src/redux/userSlice";
import Settings from "../../src/components/settingspage/Settings.tsx";
import AccountSection from "../../src/components/settingspage/AccountSection.tsx";
import EmailSection from "../../src/components/settingspage/EmailSection.tsx";
import PasswordSection from "../../src/components/settingspage/PasswordSection.tsx";
import DangerSection from "../../src/components/settingspage/DangerSection.tsx";

const reply = (status, body = {}) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

const wrap = (ui) =>
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>
  );

const toast = () => store.getState().error;
const callsTo = (suffix) =>
  global.fetch.mock.calls.filter(([url]) => url.endsWith(suffix));

beforeEach(() => {
  localStorage.clear();
  store.dispatch(clearError());
  global.fetch = vi.fn(() => reply(200, {}));
});

describe("EmailSection", () => {
  it("sends the new address with the current password, then reports and clears the password", async () => {
    const onSent = vi.fn();
    wrap(
      <EmailSection
        username="ann"
        currentPassword="Hunter2hunter2"
        onSent={onSent}
      />
    );
    fireEvent.change(screen.getByLabelText("New Email:"), {
      target: { value: "new@example.com" }
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Request Email Change/ })
    );

    await waitFor(() => expect(onSent).toHaveBeenCalled());
    const [, init] = callsTo("/api/settings/change-email")[0];
    expect(JSON.parse(init.body)).toEqual({
      username: "ann",
      currentPassword: "Hunter2hunter2",
      newEmail: "new@example.com"
    });
    expect(toast()).toMatchObject({ success: true });
  });

  it("is disabled until the current password is entered", () => {
    wrap(<EmailSection username="ann" currentPassword="" onSent={vi.fn()} />);

    expect(
      screen.getByRole("button", { name: /Request Email Change/ })
    ).toBeDisabled();
  });

  it("shows the server's reason for a refused address", async () => {
    global.fetch = vi.fn(() => reply(400, { message: "Enter a valid email." }));
    wrap(<EmailSection username="ann" currentPassword="x" onSent={vi.fn()} />);

    fireEvent.click(
      screen.getByRole("button", { name: /Request Email Change/ })
    );

    await waitFor(() =>
      expect(toast().errorMessage).toBe("Enter a valid email.")
    );
  });

  it("sends one request for a double click", async () => {
    let finish;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(reply(200, {}));
        })
    );
    wrap(<EmailSection username="ann" currentPassword="x" onSent={vi.fn()} />);
    const button = screen.getByRole("button", { name: /Request Email Change/ });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(callsTo("/api/settings/change-email")).toHaveLength(1);
    finish();
    await waitFor(() => expect(toast().success).toBe(true));
  });
});

describe("PasswordSection", () => {
  it("asks for a password reset with the current password", async () => {
    const onSent = vi.fn();
    wrap(
      <PasswordSection username="ann" currentPassword="pw" onSent={onSent} />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Request Password Reset/ })
    );

    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(callsTo("/api/settings/change-password")).toHaveLength(1);
  });
});

describe("DangerSection", () => {
  it("asks for the deletion email, and tells the player to check it", async () => {
    wrap(
      <DangerSection username="ann" currentPassword="pw" onSent={vi.fn()} />
    );

    fireEvent.click(screen.getByRole("button", { name: /Delete Account/ }));

    await waitFor(() =>
      expect(toast().errorMessage).toBe(
        "Please check your email to confirm account deletion."
      )
    );
    expect(callsTo("/api/settings/delete-account")).toHaveLength(1);
  });

  it("shows the wait left after a request, for this player only", async () => {
    localStorage.setItem(
      "lastAccountDeletion:ann",
      String(Date.now() - 10_000)
    );

    wrap(
      <DangerSection username="ann" currentPassword="pw" onSent={vi.fn()} />
    );
    expect(
      screen.getByRole("button", {
        name: /Wait \d+s to Request Deletions Again/
      })
    ).toBeDisabled();
  });

  it("does not make another player wait for the first player's request", () => {
    localStorage.setItem(
      "lastAccountDeletion:ann",
      String(Date.now() - 10_000)
    );

    wrap(
      <DangerSection username="bob" currentPassword="pw" onSent={vi.fn()} />
    );

    expect(
      screen.getByRole("button", { name: /Delete Account/ })
    ).toBeEnabled();
  });
});

describe("AccountSection", () => {
  const user = {
    username: "ann",
    email: "ann@example.com",
    verified: false,
    gameBan: false,
    chatBan: false,
    profilePicture: ""
  };

  it("sends one verification email for a double click", async () => {
    let finish;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(reply(200, {}));
        })
    );
    wrap(<AccountSection user={user} username="ann" />);
    const button = screen.getByRole("button", { name: /Verify/ });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(callsTo("/api/auth/send-verification-email")).toHaveLength(1);
    finish();
    await waitFor(() => expect(toast().success).toBe(true));
  });
});

describe("Settings page", () => {
  beforeEach(() => store.dispatch(setUser({ username: "ann", role: "user" })));

  it("says the settings could not be loaded instead of showing another account's error body", async () => {
    global.fetch = vi.fn(() => reply(500, { message: "Server error" }));
    wrap(<Settings />);

    expect(
      await screen.findByText("Could not load your settings.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Email:/)).not.toBeInTheDocument();
  });

  it("shows the account, email, password and danger sections for a loaded profile", async () => {
    global.fetch = vi.fn(() =>
      reply(200, {
        username: "ann",
        email: "ann@example.com",
        verified: true,
        gameBan: false,
        chatBan: false,
        profilePicture: ""
      })
    );
    wrap(<Settings />);

    expect(await screen.findByText("ann@example.com")).toBeInTheDocument();
    expect(screen.getByLabelText("New Email:")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Request Password Reset/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Delete Account/ })
    ).toBeInTheDocument();
  });
});

describe("Settings forms", () => {
  it("sends the new email without the spaces around it", async () => {
    wrap(<EmailSection username="ann" currentPassword="pw" onSent={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("New Email:"), {
      target: { value: " new@example.com " }
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Request Email Change/ })
    );

    await waitFor(() =>
      expect(callsTo("/api/settings/change-email")).toHaveLength(1)
    );
    const [, init] = callsTo("/api/settings/change-email")[0];
    expect(JSON.parse(init.body).newEmail).toBe("new@example.com");
  });

  it("sends the email change when the address field is submitted with Enter", async () => {
    wrap(<EmailSection username="ann" currentPassword="pw" onSent={vi.fn()} />);
    const field = screen.getByLabelText("New Email:");
    fireEvent.change(field, { target: { value: "new@example.com" } });

    fireEvent.submit(field.closest("form"));

    await waitFor(() =>
      expect(callsTo("/api/settings/change-email")).toHaveLength(1)
    );
  });

  it("keeps the current password field inside a form and does not reload on Enter", async () => {
    global.fetch = vi.fn(() =>
      reply(200, {
        username: "ann",
        email: "ann@example.com",
        verified: true,
        gameBan: false,
        profilePicture: ""
      })
    );
    store.dispatch(setUser({ username: "ann", role: "user" }));
    wrap(<Settings />);
    const field = await screen.findByLabelText("Current Password:");

    expect(field.closest("form")).not.toBeNull();
    expect(fireEvent.submit(field.closest("form"))).toBe(false);
  });
});

describe("Settings page loading", () => {
  it("says the settings are loading until the profile arrives", () => {
    global.fetch = vi.fn(() => new Promise(() => {}));
    store.dispatch(setUser({ username: "ann", role: "user" }));
    wrap(<Settings />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading settings...");
  });
});

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import SettingsActions from "../../src/components/settingspage/SettingsActions";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { logout } from "../../src/redux/userSlice";

vi.mock("../../src/redux/userSlice", async () => {
  const actual = await vi.importActual("../../src/redux/userSlice");
  return {
    ...actual,
    logout: vi.fn(() => ({ type: "LOGOUT" }))
  };
});

const LocationProbe = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="location">{pathname + search + hash}</output>;
};

const renderAt = (url) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/settings/actions" element={<SettingsActions />} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </Provider>
  );

const OUT_OF_DATE = /This link is out of date or invalid\. Request a new one\./;

// A link puts the action in the query and the token in the fragment.
const renderWithRoute = (action, token) =>
  renderAt(`/settings/actions?action=${action}#token=${token}`);

const confirm = () =>
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

const firstRequest = () => {
  const [url, init] = global.fetch.mock.calls[0];
  return { url, body: JSON.parse(init.body), method: init.method };
};

beforeEach(() => {
  vi.resetAllMocks();
  global.fetch = vi.fn();
});

describe("Confirm before anything is sent", () => {
  it.each([
    ["verify", /verify your email address/i],
    ["change-email", /change your email address/i],
    ["delete-account", /permanently delete your account/i]
  ])(
    "names the action and sends nothing for a %s link until Confirm is pressed",
    (action, wording) => {
      renderWithRoute(action, "tok123");

      expect(screen.getByText(wording)).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Confirm" })
      ).toBeInTheDocument();
      expect(screen.queryByText(OUT_OF_DATE)).toBeNull();
      expect(global.fetch).not.toHaveBeenCalled();
    }
  );
});

describe("Link handling", () => {
  it.each([
    ["a token in the query string", "?action=verify&token=old"],
    ["no token", "?action=verify"],
    ["an unknown action", "?action=bogus#token=abc"],
    ["no action", "#token=abc"]
  ])("says the link is out of date for %s", (_, url) => {
    renderAt(`/settings/actions${url}`);

    expect(screen.getByText(OUT_OF_DATE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("removes the token from the address bar and still posts it", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ message: "User verified successfully!" })
    });

    renderWithRoute("verify", "secret1");

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/settings/actions?action=verify"
      );
    });
    expect(screen.getByTestId("location")).not.toHaveTextContent("secret1");
    confirm();
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    expect(firstRequest().body).toEqual({ token: "secret1" });
  });
});

describe("Failed confirm", () => {
  it("lets the user retry after a network error", async () => {
    global.fetch
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ message: "User verified successfully!" })
      });

    renderWithRoute("verify", "123");
    confirm();

    expect(await screen.findByText(/Could not reach/)).toBeInTheDocument();
    confirm();
    expect(
      await screen.findByText("User verified successfully!")
    ).toBeInTheDocument();
  });

  it("shows a generic message and allows a retry after a non-JSON 502", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: () => Promise.reject(new SyntaxError("Unexpected token <"))
    });

    renderWithRoute("change-email", "123");
    confirm();

    expect(
      await screen.findByText("Error verifying action")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Unexpected token/)).toBeNull();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeInTheDocument();
  });

  it("offers no retry once the server refuses the link", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: () =>
        Promise.resolve({ error: "This token has already been used." })
    });

    renderWithRoute("verify", "123");
    confirm();

    expect(
      await screen.findByText("This token has already been used.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });
});

// Verify Token
describe("Verify Token Flow", () => {
  it("posts the fragment token to the verify route and shows success", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ message: "User verified successfully!" })
    });

    renderWithRoute("verify", "123");
    confirm();

    await waitFor(() => {
      expect(
        screen.getByText("User verified successfully!")
      ).toBeInTheDocument();
    });
    const { url, body, method } = firstRequest();
    expect(url).toMatch(/\/api\/auth\/verify$/);
    expect(method).toBe("POST");
    expect(body).toEqual({ token: "123" });
  });

  it("shows error on invalid verify token", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ error: "Error verifying token" })
    });

    renderWithRoute("verify", "123");
    confirm();

    await waitFor(() => {
      expect(screen.getByText("Error verifying token")).toBeInTheDocument();
    });
  });
});

// Change Email Verification
describe("Email Change Token", () => {
  it("posts the fragment token and its action, and shows success", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ message: "Email changed successfully" })
    });

    renderWithRoute("change-email", "abc123");
    confirm();

    await waitFor(() => {
      expect(
        screen.getByText("Email changed successfully")
      ).toBeInTheDocument();
    });
    const { url, body } = firstRequest();
    expect(url).toMatch(/\/api\/settings\/verify-action$/);
    expect(body).toEqual({ token: "abc123", action: "change-email" });
  });

  it("shows failure on invalid email change token", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ error: "Invalid or expired token" })
    });

    renderWithRoute("change-email", "badtoken");
    confirm();

    await waitFor(() => {
      expect(screen.getByText("Invalid or expired token")).toBeInTheDocument();
    });
  });
});

// Delete Account Verification
describe("Delete Account Token", () => {
  it("logs out and redirects on successful delete token", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ message: "Account deleted successfully" })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({})
      });

    renderWithRoute("delete-account", "delete123");
    confirm();

    await waitFor(() => {
      expect(
        screen.getByText("Account deleted successfully")
      ).toBeInTheDocument();
      expect(logout).toHaveBeenCalled();
    });
    expect(firstRequest().body).toEqual({
      token: "delete123",
      action: "delete-account"
    });
  });

  it("shows error on invalid delete account token and stays signed in", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ error: "Invalid or expired token" })
    });

    renderWithRoute("delete-account", "bad");
    confirm();

    await waitFor(() => {
      expect(screen.getByText("Invalid or expired token")).toBeInTheDocument();
    });
    expect(logout).not.toHaveBeenCalled();
  });
});

// Change Password
describe("Change Password Flow", () => {
  const fillPasswords = (value) => {
    fireEvent.change(screen.getByPlaceholderText("Enter new password"), {
      target: { value }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm new password"), {
      target: { value }
    });
  };

  it("shows error on password mismatch and sends nothing", async () => {
    renderWithRoute("change-password", "pwdtoken");

    fireEvent.change(screen.getByPlaceholderText("Enter new password"), {
      target: { value: "abc123" }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm new password"), {
      target: { value: "xyz123" }
    });
    fireEvent.click(screen.getByText("Submit New Password"));

    await waitFor(() => {
      expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("shows validation error from server", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: () =>
        Promise.resolve({
          errors: [{ msg: "Password must be at least 12 characters long." }]
        })
    });

    renderWithRoute("change-password", "abc");
    fillPasswords("Asd123");
    fireEvent.click(screen.getByText("Submit New Password"));

    await waitFor(() => {
      expect(
        screen.getByText("Password must be at least 12 characters long.")
      ).toBeInTheDocument();
    });
  });

  it("shows failure on backend error", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ error: "Invalid or expired token" })
    });

    renderWithRoute("change-password", "expiredtoken");
    fillPasswords("validPassword123");
    fireEvent.click(screen.getByText("Submit New Password"));

    await waitFor(() => {
      expect(screen.getByText("Invalid or expired token")).toBeInTheDocument();
    });
  });

  it("sends one request for a double click and re-enables the button on failure", async () => {
    let finish;
    global.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    renderWithRoute("change-password", "abc");
    fillPasswords("Strong1password");
    const submit = screen.getByText("Submit New Password");
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();

    finish({
      ok: false,
      json: () =>
        Promise.resolve({ error: "This token has already been used." })
    });
    expect(
      await screen.findByText("This token has already been used.")
    ).toBeInTheDocument();
    expect(submit).toBeEnabled();
  });

  it("posts the fragment token with the new password, then logs out", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({ message: "Password changed successfully" })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({})
      });
    window.alert = vi.fn();

    renderWithRoute("change-password", "passtoken");
    fillPasswords("strongPassword1");
    fireEvent.click(screen.getByText("Submit New Password"));

    await waitFor(() => {
      expect(
        screen.getByText("Password changed successfully")
      ).toBeInTheDocument();
      expect(logout).toHaveBeenCalled();
    });
    expect(firstRequest().body).toEqual({
      token: "passtoken",
      action: "change-password",
      newPassword: "strongPassword1"
    });
  });
});

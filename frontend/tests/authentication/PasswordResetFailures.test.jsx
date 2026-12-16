import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import PasswordReset from "../../src/components/authentication/subcomponents/PasswordReset";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { MemoryRouter } from "react-router-dom";

const UNREACHABLE =
  "Could not reach the server. Check your connection and try again.";

const verified = {
  ok: true,
  json: () => Promise.resolve({ email: "a@b.test" })
};
const unreachable = () => Promise.reject(new TypeError("Failed to fetch"));

// The token check succeeds; the reset call gets `resetCall`.
const stubReset = (resetCall) =>
  vi.stubGlobal(
    "fetch",
    vi.fn((url) =>
      url.includes("/verifyreset") ? Promise.resolve(verified) : resetCall()
    )
  );

const renderAt = (entry) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[entry]}>
        <PasswordReset />
      </MemoryRouter>
    </Provider>
  );

const submitNewPassword = async () => {
  await waitFor(() => screen.getByPlaceholderText("New Password"));
  fireEvent.change(screen.getByPlaceholderText("New Password"), {
    target: { value: "NewPass12345" }
  });
  fireEvent.change(screen.getByPlaceholderText(/Confirm New Password/i), {
    target: { value: "NewPass12345" }
  });
  fireEvent.click(screen.getByRole("button", { name: /Reset Password/i }));
};

beforeEach(() => {
  vi.resetAllMocks();
  store.dispatch({ type: "error/clearError" });
});

describe("resetting the password", () => {
  it("shows the server's reason when the link was already used", async () => {
    stubReset(() =>
      Promise.resolve({
        ok: false,
        status: 400,
        json: () => Promise.resolve({ error: "Token already used" })
      })
    );

    renderAt("/auth/forgotpassword#token=valid-token");
    await submitNewPassword();

    expect(await screen.findByText("Token already used")).toBeInTheDocument();
  });

  it("shows the rule a short password breaks", async () => {
    stubReset(() =>
      Promise.resolve({
        ok: false,
        status: 400,
        json: async () => ({
          message: "Password must be at least 12 characters long.",
          errors: [{ msg: "Password must be at least 12 characters long." }]
        })
      })
    );

    renderAt("/auth/forgotpassword#token=valid-token");
    await submitNewPassword();

    expect(
      await screen.findByText("Password must be at least 12 characters long.")
    ).toBeInTheDocument();
  });

  it("shows a message when the server cannot be reached", async () => {
    stubReset(unreachable);

    renderAt("/auth/forgotpassword#token=valid-token");
    await submitNewPassword();

    expect(
      await screen.findByText("Password reset failed")
    ).toBeInTheDocument();
  });
});

describe("checking the reset link", () => {
  it("shows the server's reason when the link was already used", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 400,
          json: () => Promise.resolve({ error: "Token already used" })
        })
      )
    );

    renderAt("/auth/forgotpassword#token=used-token");

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe("Token already used")
    );
  });

  it("says the link is invalid or expired when the server gave no reason", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          status: 400,
          json: () => Promise.resolve({})
        })
      )
    );

    renderAt("/auth/forgotpassword#token=old-token");

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Invalid or expired token"
      )
    );
  });
});

describe("the resend hint after an email was sent", () => {
  it("is plain text, not a link that does nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({ ok: true, status: 200, json: async () => ({}) })
      )
    );
    renderAt("/auth/forgotpassword");
    fireEvent.change(screen.getByPlaceholderText(/Email/i), {
      target: { value: "test@example.com" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Send Email/i }));

    expect(
      await screen.findByText(/Send again in 60 seconds/i)
    ).toBeInTheDocument();
    expect(document.querySelectorAll("a:not([href])")).toHaveLength(0);
  });
});

describe("requests that cannot reach the server", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(unreachable)));

  it("reports a failed email request", async () => {
    renderAt("/auth/forgotpassword");
    fireEvent.change(screen.getByPlaceholderText(/Email/i), {
      target: { value: "test@example.com" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Send Email/i }));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(UNREACHABLE)
    );
  });

  it("says the link could not be checked, not that it is invalid", async () => {
    renderAt("/auth/forgotpassword#token=valid-token");

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Could not check your reset link. Check your connection and try again."
      )
    );
  });
});

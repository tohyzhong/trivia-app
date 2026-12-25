import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import PasswordReset from "../../src/components/authentication/subcomponents/PasswordReset";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { MemoryRouter } from "react-router-dom";

const mockNavigate = vi.fn();
const mockDispatch = vi.fn((action) => store.dispatch(action));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate
  };
});

vi.mock("react-redux", async () => {
  const actual = await vi.importActual("react-redux");
  return {
    ...actual,
    useDispatch: () => mockDispatch,
    useSelector: actual.useSelector
  };
});

describe("PasswordReset", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    mockNavigate.mockClear();
    mockDispatch.mockClear();
  });

  it("renders forgot password form when no token", () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByPlaceholderText(/Email/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Send Email/i })
    ).toBeInTheDocument();
    // Back and submit look as they do on the sign-in page.
    expect(screen.getByRole("button", { name: /Send Email/i })).toHaveClass(
      "action-button",
      "success"
    );
    expect(screen.getByRole("link", { name: "Back" })).toHaveClass(
      "back-button"
    );
  });

  it("shows countdown at 60 when email sent", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              message: "Password reset link sent to your email."
            })
        })
      )
    );

    render(
      <Provider store={store}>
        <MemoryRouter>
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );

    fireEvent.change(screen.getByPlaceholderText(/Email/i), {
      target: { value: "test@example.com" }
    });

    fireEvent.click(screen.getByRole("button", { name: /Send Email/i }));

    await waitFor(() => {
      expect(screen.getByText(/Resend Email \(60\)/i)).toBeInTheDocument();
    });
  });

  it("shows error when email not sent", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          json: () => Promise.resolve({})
        })
      )
    );

    render(
      <Provider store={store}>
        <MemoryRouter>
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );

    fireEvent.change(screen.getByPlaceholderText(/Email/i), {
      target: { value: "test@example.com" }
    });

    fireEvent.click(screen.getByRole("button", { name: /Send Email/i }));

    await waitFor(() => {
      expect(store.getState().error.errorMessage).toBe("Failed to send OTP");
    });
  });

  it("shows the message of a refused email address", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: false,
          json: () => Promise.resolve({ message: "Email is not valid" })
        })
      )
    );

    render(
      <Provider store={store}>
        <MemoryRouter>
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );
    fireEvent.change(screen.getByPlaceholderText(/Email/i), {
      target: { value: "test@example.com" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Send Email/i }));

    await waitFor(() => {
      expect(store.getState().error.errorMessage).toBe("Email is not valid");
    });
  });
});

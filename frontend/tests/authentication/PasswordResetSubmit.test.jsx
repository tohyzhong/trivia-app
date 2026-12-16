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

describe("PasswordReset when the new password is submitted", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    mockNavigate.mockClear();
    mockDispatch.mockClear();
  });

  it("successful password reset redirects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url) => {
        if (url.includes("/verifyreset")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ email: "test@example.com" })
          });
        }
        if (url.includes("/resetpassword")) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve({ message: "Password reset successfully." })
          });
        }
        return Promise.resolve({
          ok: false,
          json: () => Promise.resolve({})
        });
      })
    );

    window.alert = vi.fn();

    render(
      <Provider store={store}>
        <MemoryRouter
          initialEntries={["/auth/forgotpassword#token=valid-token"]}
        >
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => screen.getByPlaceholderText("New Password"));

    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "Password1234" }
    });
    fireEvent.change(screen.getByPlaceholderText(/Confirm New Password/i), {
      target: { value: "Password1234" }
    });

    fireEvent.click(screen.getByRole("button", { name: /Reset Password/i }));

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalledWith(
        "Password reset successfully. Redirecting to Login Page..."
      );
      expect(mockNavigate).toHaveBeenCalledWith("/auth/login");
    });
  });

  it("shows server errors on failed reset", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url) => {
        if (url.includes("/verifyreset")) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ email: "test@example.com" })
          });
        }
        if (url.includes("/resetpassword")) {
          return Promise.resolve({
            ok: false,
            json: () =>
              Promise.resolve({
                errors: [
                  { msg: "Password must be at least 12 characters long." }
                ]
              })
          });
        }
        return Promise.resolve({
          ok: false,
          json: () => Promise.resolve({})
        });
      })
    );

    render(
      <Provider store={store}>
        <MemoryRouter
          initialEntries={["/auth/forgotpassword#token=valid-token"]}
        >
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => screen.getByPlaceholderText("New Password"));

    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "a123" }
    });
    fireEvent.change(screen.getByPlaceholderText(/Confirm New Password/i), {
      target: { value: "a123" }
    });

    fireEvent.click(screen.getByRole("button", { name: /Reset Password/i }));

    expect(
      await screen.findByText("Password must be at least 12 characters long.")
    ).toBeInTheDocument();
  });
});

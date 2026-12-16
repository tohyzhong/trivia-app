import { afterEach, describe, it, expect, vi } from "vitest";
import {
  act,
  render,
  renderHook,
  screen,
  fireEvent,
  waitFor
} from "@testing-library/react";
import "@testing-library/jest-dom";
import SignupPage from "../../src/components/authentication/subcomponents/SignupPage";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { useSignup } from "../../src/components/authentication/subcomponents/useSignup";
import { MemoryRouter, useLocation } from "react-router-dom";
import React from "react";

const Where = () => {
  const { pathname } = useLocation();
  return <output data-testid="location">{pathname}</output>;
};

describe("SignupPage when the registration is sent", () => {
  it("calls register API, shows a toast and opens the sign-in page without a reload", async () => {
    const mockFetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ message: "User registered" })
      })
    );
    vi.stubGlobal("fetch", mockFetch);
    const alertMock = vi.spyOn(window, "alert").mockImplementation(() => {});
    store.dispatch({ type: "error/clearError" });
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/auth/signup"]}>
          <SignupPage />
          <Where />
        </MemoryRouter>
      </Provider>
    );

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "test@example.com" }
    });
    fireEvent.change(screen.getByPlaceholderText("Username"), {
      target: { value: "newuser" }
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "123456" }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "123456" }
    });
    fireEvent.click(screen.getByText("Register"));

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/auth/login")
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(alertMock).not.toHaveBeenCalled();
    expect(store.getState().error).toMatchObject({
      errorMessage: "Registered successfully. You can sign in now.",
      success: true
    });

    vi.restoreAllMocks();
  });

  it("sends one request when Register is pressed twice", async () => {
    const mockFetch = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal("fetch", mockFetch);
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "test@example.com" }
    });
    fireEvent.change(screen.getByPlaceholderText("Username"), {
      target: { value: "newuser" }
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "123456" }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "123456" }
    });

    fireEvent.click(screen.getByRole("button", { name: /register/i }));
    fireEvent.click(screen.getByRole("button", { name: /register/i }));

    expect(mockFetch).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("says the server could not be reached when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "test@example.com" }
    });
    fireEvent.change(screen.getByPlaceholderText("Username"), {
      target: { value: "newuser" }
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "123456" }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "123456" }
    });

    fireEvent.click(screen.getByRole("button", { name: /register/i }));

    expect(
      await screen.findByText(/could not reach the server/i)
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("displays server validation errors from data.errors", async () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );

    const mockErrors = [
      { msg: "Username must be between 5 to 16 characters long" },
      { msg: "Password must be at least 12 characters long." }
    ];

    const mockFetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        json: () => Promise.resolve({ errors: mockErrors })
      })
    );
    vi.stubGlobal("fetch", mockFetch);

    fireEvent.change(screen.getByPlaceholderText(/Email/i), {
      target: { value: "testemail@gmail.com" }
    });
    fireEvent.change(screen.getByPlaceholderText(/Username/i), {
      target: { value: "asd" }
    });
    fireEvent.change(screen.getByPlaceholderText(/^Password$/i), {
      target: { value: "short" }
    });
    fireEvent.change(screen.getByPlaceholderText(/Confirm Password/i), {
      target: { value: "short" }
    });

    fireEvent.click(screen.getByRole("button", { name: /register/i }));

    for (const err of mockErrors) {
      expect(await screen.findByText(err.msg)).toBeInTheDocument();
    }

    vi.restoreAllMocks();
  });
});

describe("useSignup", () => {
  const FORM = {
    email: "test@example.com",
    username: "newuser",
    password: "Password1234",
    passwordConfirmation: "Password1234"
  };
  const submit = { preventDefault: () => {} };

  const open = (form = FORM) =>
    renderHook((props) => useSignup(props), {
      initialProps: form,
      wrapper: ({ children }) => (
        <Provider store={store}>
          <MemoryRouter>{children}</MemoryRouter>
        </Provider>
      )
    });

  afterEach(() => vi.unstubAllGlobals());

  it("starts with no reason listed, and drops the last one while a corrected form is sent", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {}))
    );
    const { result, rerender } = open({
      ...FORM,
      passwordConfirmation: "Password1235"
    });
    expect(result.current.errorMessages).toEqual([]);
    act(() => {
      result.current.handleRegister(submit);
    });
    expect(result.current.errorMessages).toEqual(["Passwords do not match"]);

    rerender(FORM);
    act(() => {
      result.current.handleRegister(submit);
    });

    expect(result.current.errorMessages).toEqual([]);
  });

  it("posts the email, username and password, and says registration failed when the server gives no reason", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({})
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = open();

    await act(() => result.current.handleRegister(submit));

    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/auth/register");
    expect(request.method).toBe("POST");
    expect(JSON.parse(request.body)).toEqual({
      email: "test@example.com",
      username: "newuser",
      password: "Password1234"
    });
    expect(result.current.errorMessages).toEqual(["Registration failed"]);
  });
});

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import "@testing-library/jest-dom";
import PasswordReset from "../../src/components/authentication/subcomponents/PasswordReset";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { Link, MemoryRouter, useLocation } from "react-router-dom";

const LocationProbe = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="location">{pathname + search + hash}</output>;
};

const OUT_OF_DATE = /This link is out of date or invalid\. Request a new one\./;

afterEach(() => vi.unstubAllGlobals());

const renderAt = (url) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[url]}>
        <PasswordReset />
        <LocationProbe />
      </MemoryRouter>
    </Provider>
  );

describe("PasswordReset link", () => {
  it("ignores a token in the query string", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/auth/forgotpassword?token=old"]}>
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByPlaceholderText(/Email/i)).toBeInTheDocument();
    expect(screen.getByText(OUT_OF_DATE)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows no out-of-date message on the plain request page", () => {
    renderAt("/auth/forgotpassword");

    expect(screen.getByPlaceholderText(/Email/i)).toBeInTheDocument();
    expect(screen.queryByText(OUT_OF_DATE)).toBeNull();
  });
});

describe("with a token in the fragment", () => {
  it("posts the fragment token to verifyreset, then to resetpassword on confirm", async () => {
    const fetchSpy = vi.fn((url) =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve(
            url.includes("/verifyreset") ? { email: "test@example.com" } : {}
          )
      })
    );
    vi.stubGlobal("fetch", fetchSpy);
    window.alert = vi.fn();

    render(
      <Provider store={store}>
        <MemoryRouter
          initialEntries={["/auth/forgotpassword#token=valid-token"]}
        >
          <PasswordReset />
          <LocationProbe />
        </MemoryRouter>
      </Provider>
    );

    await waitFor(() => screen.getByPlaceholderText("New Password"));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("location")).toHaveTextContent(
      /^\/auth\/forgotpassword$/
    );

    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "Password1234" }
    });
    fireEvent.change(screen.getByPlaceholderText(/Confirm New Password/i), {
      target: { value: "Password1234" }
    });
    const submit = screen.getByRole("button", { name: /Reset Password/i });
    expect(submit).toHaveClass("action-button", "success");
    fireEvent.click(submit);

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    const bodies = fetchSpy.mock.calls.map(([url, init]) => [
      url,
      JSON.parse(init.body)
    ]);
    expect(bodies[0][0]).toMatch(/\/api\/auth\/verifyreset$/);
    expect(bodies[0][1]).toEqual({ token: "valid-token" });
    expect(bodies[1][0]).toMatch(/\/api\/auth\/resetpassword$/);
    expect(bodies[1][1]).toEqual({
      token: "valid-token",
      password: "Password1234"
    });
  });
});

describe("when the reset fails", () => {
  it.each([
    [
      "the server's error",
      () =>
        Promise.resolve({
          ok: false,
          json: () =>
            Promise.resolve({ error: "This token has already been used." })
        }),
      "This token has already been used."
    ],
    [
      "a generic message for a non-JSON failure",
      () =>
        Promise.resolve({
          ok: false,
          json: () => Promise.reject(new SyntaxError("Unexpected token <"))
        }),
      "Password reset failed"
    ],
    [
      "a generic message for a network error",
      () => Promise.reject(new TypeError("Failed to fetch")),
      "Password reset failed"
    ]
  ])("shows %s when the reset fails", async (_, failure, expected) => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url) =>
        url.includes("/verifyreset")
          ? Promise.resolve({
              ok: true,
              json: () => Promise.resolve({ email: "test@example.com" })
            })
          : failure()
      )
    );

    renderAt("/auth/forgotpassword#token=valid-token");
    await waitFor(() => screen.getByPlaceholderText("New Password"));
    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "Password1234" }
    });
    fireEvent.change(screen.getByPlaceholderText(/Confirm New Password/i), {
      target: { value: "Password1234" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Reset Password/i }));

    expect(await screen.findByText(expected)).toBeInTheDocument();
  });
});

describe("a link opened on the page that is already showing", () => {
  it("is checked with the server, and the new password form follows", async () => {
    const fetchSpy = vi.fn(async () => ({
      ok: true,
      json: async () => ({ email: "test@example.com" })
    }));
    vi.stubGlobal("fetch", fetchSpy);
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/auth/forgotpassword"]}>
          <PasswordReset />
          <Link to="/auth/forgotpassword#token=later-token">mailed link</Link>
        </MemoryRouter>
      </Provider>
    );

    fireEvent.click(screen.getByText("mailed link"));

    expect(
      await screen.findByPlaceholderText("New Password")
    ).toBeInTheDocument();
    expect(JSON.parse(fetchSpy.mock.calls[0][1].body)).toEqual({
      token: "later-token"
    });
  });
});

import React from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { logout } from "../../src/redux/userSlice";
import LoginPage from "../../src/components/authentication/subcomponents/LoginPage.tsx";

const reply = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body)
});

const staffAccount = {
  email: "staff@example.test",
  verified: true,
  role: "admin",
  chatBan: false,
  gameBan: false
};

const signInWithPassword = () => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    </Provider>
  );
  fireEvent.change(screen.getByPlaceholderText(/Username/i), {
    target: { value: "qaadmin1" }
  });
  fireEvent.change(screen.getByPlaceholderText(/Password/i), {
    target: { value: "Password1234" }
  });
  fireEvent.click(screen.getByRole("button", { name: /Login/i }));
};

describe("LoginPage for a staff account", () => {
  beforeEach(() => {
    store.dispatch(logout());
    vi.stubGlobal("fetch", vi.fn());
    // Signing in sends the page to "/"; jsdom cannot navigate.
    delete window.location;
    window.location = { href: "" };
  });

  it("asks for the code after the password and signs in only once the code is accepted", async () => {
    fetch
      .mockResolvedValueOnce(reply({ mfa: "code" }))
      .mockResolvedValueOnce(reply(staffAccount));

    signInWithPassword();

    const field = await screen.findByPlaceholderText(
      /Authenticator or recovery code/i
    );
    expect(store.getState().user.isAuthenticated).toBeFalsy();
    fireEvent.change(field, { target: { value: "287082" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify/i }));

    await waitFor(() =>
      expect(store.getState().user.isAuthenticated).toBe(true)
    );
    expect(store.getState().user).toMatchObject({
      username: "qaadmin1",
      role: "admin"
    });
  });

  it("returns to the password form and says why when the code step has expired", async () => {
    fetch
      .mockResolvedValueOnce(reply({ mfa: "code" }))
      .mockResolvedValueOnce(
        reply({ message: "This step has expired. Sign in again." }, 403)
      );
    signInWithPassword();
    fireEvent.change(
      await screen.findByPlaceholderText(/Authenticator or recovery code/i),
      { target: { value: "287082" } }
    );

    fireEvent.click(screen.getByRole("button", { name: /Verify/i }));

    expect(
      await screen.findByText("This step has expired. Sign in again.")
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Password/i)).toBeInTheDocument();
    expect(store.getState().user.isAuthenticated).toBeFalsy();
  });

  it("returns to the password form from the code step", async () => {
    fetch.mockResolvedValueOnce(reply({ mfa: "code" }));
    signInWithPassword();
    await screen.findByPlaceholderText(/Authenticator or recovery code/i);

    fireEvent.click(screen.getByRole("button", { name: /Back/i }));

    expect(screen.getByPlaceholderText(/Password/i)).toBeInTheDocument();
  });

  it.each([
    [true, /emailed you a link to set one up/i],
    [false, /setup email could not be sent/i]
  ])(
    "tells an account without an authenticator the link was sent (%s)",
    async (mailSent, text) => {
      fetch.mockResolvedValueOnce(reply({ mfa: "enrol", mailSent }));

      signInWithPassword();

      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(store.getState().user.isAuthenticated).toBeFalsy();
    }
  );
});

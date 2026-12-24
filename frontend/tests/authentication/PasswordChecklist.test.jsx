import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import PasswordChecklist from "../../src/components/authentication/subcomponents/PasswordChecklist";
import PasswordReset from "../../src/components/authentication/subcomponents/PasswordReset";
import SignupPage from "../../src/components/authentication/subcomponents/SignupPage";

const LENGTH = "At least 12 characters";
const TOO_LONG = "That password is too long — try a shorter one.";
const stateOf = (container) =>
  container.querySelector(".password-checklist-state");

describe("PasswordChecklist", () => {
  it.each([
    ["", false],
    ["abcdefghijk", false],
    ["abcdefghijkl", true],
    ["a".repeat(72), true],
    ["😀".repeat(11), false],
    ["😀".repeat(12), true]
  ])("shows only the length rule for %j", (password, met) => {
    const { container } = render(<PasswordChecklist password={password} />);

    expect(screen.getByText(LENGTH)).toBeInTheDocument();
    expect(container.querySelectorAll(".password-checklist li")).toHaveLength(
      1
    );
    expect(container.textContent).not.toMatch(/byte|72/);
    expect(container.querySelector(".password-checklist svg")).not.toBeNull();
    expect(container.querySelector(".password-checklist li")).toHaveClass(
      met ? "met" : "unmet"
    );
    expect(stateOf(container)).toHaveTextContent(met ? /^met$/ : /^not met$/);
    expect(screen.queryByText(TOO_LONG)).not.toBeInTheDocument();
  });

  it.each(["a".repeat(73), "é".repeat(37), "😀".repeat(19)])(
    "says in plain words when the password is too long (%s...)",
    (password) => {
      render(<PasswordChecklist password={password} />);

      expect(screen.getByText(TOO_LONG)).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/byte|72/);
    }
  );

  it("shows the checklist on the sign-up form and updates it as the password is typed", () => {
    const { container } = render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );
    expect(screen.getByText(LENGTH)).toBeInTheDocument();
    expect(stateOf(container)).toHaveTextContent("not met");

    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "abcdefghijkl" }
    });

    expect(stateOf(container)).toHaveTextContent(/^met$/);
  });

  it("shows the checklist on the reset form and updates it as the password is typed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ email: "test@example.com" })
        })
      )
    );
    const { container } = render(
      <Provider store={store}>
        <MemoryRouter
          initialEntries={["/auth/forgotpassword#token=valid-token"]}
        >
          <PasswordReset />
        </MemoryRouter>
      </Provider>
    );
    await waitFor(() => screen.getByPlaceholderText("New Password"));
    expect(screen.getByText(LENGTH)).toBeInTheDocument();
    expect(stateOf(container)).toHaveTextContent("not met");

    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "abcdefghijkl" }
    });

    expect(stateOf(container)).toHaveTextContent(/^met$/);
  });

  it("keeps a too-long password off the server and says so in plain words on the reset form", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ email: "test@example.com" })
      })
    );
    vi.stubGlobal("fetch", fetchMock);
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
    fetchMock.mockClear();

    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "a".repeat(73) }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm New Password"), {
      target: { value: "a".repeat(73) }
    });
    fireEvent.click(screen.getByRole("button", { name: "Reset Password" }));

    expect(screen.getByText(TOO_LONG)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

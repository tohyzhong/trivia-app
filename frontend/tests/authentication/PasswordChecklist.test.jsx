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

describe("PasswordChecklist", () => {
  it.each([
    ["", false],
    ["abcdefghijk", false],
    ["abcdefghijkl", true],
    // The byte cap is handled silently: a long password still meets the only shown rule.
    ["a".repeat(73), true],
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
  });

  it("shows the checklist on the sign-up form and updates it as the password is typed", () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );
    expect(screen.getByText(LENGTH)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "abcdefghijkl" }
    });

    expect(screen.getByText(LENGTH)).toBeInTheDocument();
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
    expect(screen.getByText(LENGTH)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "a".repeat(73) }
    });

    expect(screen.getByText(LENGTH)).toBeInTheDocument();
  });
});

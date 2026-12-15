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
const BYTES = /^. At most 72 bytes/;

// The same boundaries as the server's shared password list: [password, 12 characters met, 72 bytes met].
const BOUNDARIES = [
  ["", false, true],
  ["abcdefghijk", false, true],
  ["abcdefghijkl", true, true],
  ["a".repeat(72), true, true],
  ["a".repeat(73), true, false],
  ["é".repeat(36), true, true],
  ["é".repeat(37), true, false],
  ["😀".repeat(11), false, true],
  ["😀".repeat(12), true, true],
  ["😀".repeat(18), true, true],
  ["😀".repeat(19), true, false]
];

const mark = (met) => (met ? "✓" : "✗");

function expectRules(lengthMet, bytesMet) {
  expect(screen.getByText(`${mark(lengthMet)} ${LENGTH}`)).toBeInTheDocument();
  const bytes = screen.getByText(BYTES);
  expect(bytes.textContent.startsWith(mark(bytesMet))).toBe(true);
}

describe("PasswordChecklist", () => {
  it.each(BOUNDARIES)(
    "ticks the rules a %j password meets",
    (password, lengthMet, bytesMet) => {
      render(<PasswordChecklist password={password} />);
      expectRules(lengthMet, bytesMet);
    }
  );

  it("shows the checklist on the sign-up form and updates it as the password is typed", () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );
    expectRules(false, true);

    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "abcdefghijkl" }
    });

    expectRules(true, true);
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
    expectRules(false, true);

    fireEvent.change(screen.getByPlaceholderText("New Password"), {
      target: { value: "a".repeat(73) }
    });

    expectRules(true, false);
  });
});

import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import SettingsActions from "../../src/components/settingspage/SettingsActions.tsx";

const reply = (status, body = {}) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

const renderAt = (action) =>
  render(
    <Provider store={store}>
      <MemoryRouter
        initialEntries={[`/settings/actions?action=${action}#token=tok`]}
      >
        <SettingsActions />
      </MemoryRouter>
    </Provider>
  );

beforeEach(() => {
  global.fetch = vi.fn();
});

describe("Delete-account link", () => {
  it("keeps the result on the page after the session ends instead of leaving at once", async () => {
    global.fetch = vi.fn((url) =>
      url.endsWith("/api/auth/logout")
        ? reply(200, {})
        : reply(200, { message: "Account deleted successfully" })
    );
    renderAt("delete-account");

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Account deleted successfully"
    );
    await waitFor(() =>
      expect(
        global.fetch.mock.calls.some(([url]) =>
          url.endsWith("/api/auth/logout")
        )
      ).toBe(true)
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Account deleted successfully"
    );
  });

  it("does not end the session when the server refused the link", async () => {
    global.fetch = vi.fn(() =>
      reply(400, { message: "Invalid or expired token" })
    );
    renderAt("delete-account");

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid or expired token"
    );
    expect(
      global.fetch.mock.calls.some(([url]) => url.endsWith("/api/auth/logout"))
    ).toBe(false);
  });
});

describe("Change-password form", () => {
  it("names both password fields and marks them as new passwords", () => {
    renderAt("change-password");

    for (const name of ["New Password", "Confirm New Password"]) {
      expect(screen.getByLabelText(name)).toHaveAttribute(
        "autocomplete",
        "new-password"
      );
    }
  });

  it("submits with Enter, as a form does", async () => {
    global.fetch = vi.fn(() =>
      reply(400, { error: "This token has expired." })
    );
    renderAt("change-password");
    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "Strong1password" }
    });
    fireEvent.change(screen.getByLabelText("Confirm New Password"), {
      target: { value: "Strong1password" }
    });

    fireEvent.submit(
      screen.getByRole("button", { name: "Submit New Password" })
    );

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This token has expired."
    );
  });
});

describe("Result of a link action", () => {
  it("colours a refusal red and a success green, whichever way the text is given", async () => {
    renderAt("change-password");
    fireEvent.change(screen.getByLabelText("New Password"), {
      target: { value: "one" }
    });
    fireEvent.change(screen.getByLabelText("Confirm New Password"), {
      target: { value: "two" }
    });

    fireEvent.submit(
      screen.getByRole("button", { name: "Submit New Password" })
    );

    expect(await screen.findByText("Passwords do not match")).toHaveClass(
      "error"
    );

    global.fetch = vi.fn(() => reply(200, { message: "All good" }));
    cleanup();
    renderAt("verify");
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("All good")).toHaveClass("settings-success");
  });

  it("moves the keyboard focus to the result when Confirm goes away", async () => {
    global.fetch = vi.fn(() => reply(200, { message: "All good" }));
    renderAt("verify");

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    const result = await screen.findByText("All good");
    await waitFor(() => expect(result.closest("[tabindex]")).toHaveFocus());
  });

  it("announces a failure through an alert region and a success through a status region", async () => {
    global.fetch = vi.fn(() => reply(400, { message: "Link used" }));
    renderAt("verify");

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Link used");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

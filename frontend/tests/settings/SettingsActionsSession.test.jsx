import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import "@testing-library/jest-dom";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import SettingsActions from "../../src/components/settingspage/SettingsActions";
import store from "../../src/redux/store";
import { logout } from "../../src/redux/userSlice";

vi.mock("../../src/redux/userSlice", async () => {
  const actual = await vi.importActual("../../src/redux/userSlice");
  return { ...actual, logout: vi.fn(() => ({ type: "LOGOUT" })) };
});

const confirmLink = async (action, reply) => {
  global.fetch = vi.fn().mockResolvedValue(reply);
  render(
    <Provider store={store}>
      <MemoryRouter
        initialEntries={[`/settings/actions?action=${action}#token=abc123`]}
      >
        <Routes>
          <Route path="/settings/actions" element={<SettingsActions />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("a confirmed email change", () => {
  it("signs this browser out, since the server ended the account's sessions", async () => {
    await confirmLink("change-email", {
      ok: true,
      json: () => Promise.resolve({ message: "Email changed successfully" })
    });

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it("keeps the session when the change was refused", async () => {
    await confirmLink("change-email", {
      ok: false,
      status: 400,
      json: () => Promise.resolve({ error: "Email is already in use" })
    });

    await screen.findByText("Email is already in use");
    expect(logout).not.toHaveBeenCalled();
  });
});

import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NavigationBar from "../../src/components/navigationbar/NavigationBar.tsx";
import store from "../../src/redux/store";
import { setGuest } from "../../src/redux/userSlice";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

describe("a guest's header", () => {
  beforeEach(() => store.dispatch(setGuest("Guest-ABCD2345")));

  it("has one sign-up action, and keeps Login and Leave guest", () => {
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/"]}>
          <NavigationBar />
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getAllByRole("link", { name: "Sign up" })).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Sign Up" })
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Leave guest" })
    ).toBeInTheDocument();
  });
});

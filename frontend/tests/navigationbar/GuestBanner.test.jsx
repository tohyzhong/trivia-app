import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import store from "../../src/redux/store";
import { setGuest, setUser } from "../../src/redux/userSlice";
import GuestBanner from "../../src/components/navigationbar/GuestBanner.tsx";

const show = () =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<GuestBanner />} />
          <Route path="/auth/signup" element={<div>Sign-up page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

beforeEach(() => store.dispatch(setGuest("Guest-ABCD2345")));

describe("GuestBanner", () => {
  it("shows plain text and a Sign up button that goes to sign-up", () => {
    show();

    expect(screen.getByText("Guest — scores not saved.")).toBeInTheDocument();
    const signUp = screen.getByRole("link", { name: "Sign up" });
    expect(signUp).toHaveAttribute("href", "/auth/signup");
    expect(signUp).toHaveClass("action-button", "plain");
    expect(screen.queryByText(/sign up to keep/i)).not.toBeInTheDocument();
    fireEvent.click(signUp);
    expect(screen.getByText("Sign-up page")).toBeInTheDocument();
  });

  it("shows nothing for an account", () => {
    store.dispatch(setUser({ username: "alice", verified: true }));
    const { container } = show();

    expect(container).toBeEmptyDOMElement();
  });
});

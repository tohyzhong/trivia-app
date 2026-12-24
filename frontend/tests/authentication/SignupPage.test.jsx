import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import SignupPage from "../../src/components/authentication/subcomponents/SignupPage";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { MemoryRouter } from "react-router-dom";
import React from "react";

describe("SignupPage", () => {
  it("renders all required input fields and links", () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );

    // Inputs
    expect(screen.getByPlaceholderText(/Email/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Username/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/^Password$/i)).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Confirm Password/i)
    ).toBeInTheDocument();

    expect(screen.getByText(/have an account/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /log in here/i })
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: /register/i })
    ).toBeInTheDocument();

    const backLink = screen.getByRole("link", { name: /back/i });
    expect(backLink).toBeInTheDocument();
    expect(backLink).toHaveAttribute("href", "/");
  });

  it("shows error when passwords do not match", async () => {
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
      target: { value: "niceuser" }
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "abc123" }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "xyz456" }
    });

    fireEvent.click(screen.getByText("Register"));
    expect(
      await screen.findByText(/Passwords do not match/i)
    ).toBeInTheDocument();
  });

  it("keeps a too-long password off the server and says so in plain words", async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock;
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );

    fireEvent.change(screen.getByPlaceholderText("Username"), {
      target: { value: "longpass" }
    });
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "longpass@example.com" }
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "a".repeat(73) }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "a".repeat(73) }
    });
    fireEvent.click(screen.getByText("Register"));

    expect(
      screen.getByText("That password is too long — try a shorter one.")
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks profane usernames", async () => {
    render(
      <Provider store={store}>
        <MemoryRouter>
          <SignupPage />
        </MemoryRouter>
      </Provider>
    );

    fireEvent.change(screen.getByPlaceholderText("Username"), {
      target: { value: "asshole" }
    });

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "test@example.com" }
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "abc123" }
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm Password"), {
      target: { value: "abc123" }
    });
    await fireEvent.click(screen.getByText("Register"));
    expect(
      await screen.findByText(/Username contains profanities/i)
    ).toBeInTheDocument();
  });
});

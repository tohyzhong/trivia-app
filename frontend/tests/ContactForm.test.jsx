import { describe, it, vi, expect, beforeEach } from "vitest";
import { screen, render, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import React from "react";
import ContactForm from "../src/components/contact/ContactForm.tsx";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../src/redux/store";
import { setUser } from "../src/redux/userSlice";
import { setError, clearError } from "../src/redux/errorSlice";

const mockDispatch = vi.fn((action) => store.dispatch(action));
vi.mock("react-redux", async () => {
  const actual = await vi.importActual("react-redux");
  return {
    ...actual,
    useDispatch: () => mockDispatch,
    useSelector: actual.useSelector
  };
});

const renderWithStore = () => {
  render(
    <MemoryRouter>
      <Provider store={store}>
        <ContactForm />
      </Provider>
    </MemoryRouter>
  );
};

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual("framer-motion");
  return {
    ...actual,
    motion: {
      div: ({ children, className }) => (
        <div className={className}>{children}</div>
      )
    }
  };
});

describe("ContactForm", () => {
  let fetchMock;

  it("says under the email address how to have a picture or question removed", () => {
    renderWithStore();

    const line = screen.getByText(
      "If a picture or question infringes your rights, tell us here and name the question; we remove it within 3 business days."
    );
    const email = screen.getByRole("link", { name: "therizzquiz@gmail.com" });
    expect(email.compareDocumentPosition(line)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.spyOn(global, "fetch");
  });

  it("submits the form and handles success", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({})
    });

    store.dispatch(
      setUser({
        isAuthenticated: true,
        username: "testuser",
        email: "test@example.com"
      })
    );

    renderWithStore();

    fireEvent.change(screen.getByLabelText("Name:"), {
      target: { value: "John Doe" }
    });
    fireEvent.change(screen.getByLabelText(/subject/i), {
      target: { value: "Test Subject" }
    });
    fireEvent.change(screen.getByLabelText(/message/i), {
      target: { value: "Test message body" }
    });

    fireEvent.submit(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/settings/contact"),
        expect.objectContaining({
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": "test-csrf-token"
          },
          body: JSON.stringify({
            name: "John Doe",
            username: "testuser",
            email: "test@example.com",
            subject: "Test Subject",
            message: "Test message body"
          })
        })
      );
    });

    expect(screen.getByLabelText("Name:")).toHaveValue("");
    expect(screen.getByLabelText(/subject/i)).toHaveValue("");
    expect(screen.getByLabelText(/message/i)).toHaveValue("");
  });

  it("handles failed submission", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({
        message: "Server error"
      })
    });

    store.dispatch(
      setUser({
        isAuthenticated: false,
        username: "",
        email: ""
      })
    );

    renderWithStore();

    fireEvent.change(screen.getByLabelText("Name:"), {
      target: { value: "Jane" }
    });
    fireEvent.change(screen.getByLabelText(/username/i), {
      target: { value: "jane123" }
    });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "jane@example.com" }
    });
    fireEvent.change(screen.getByLabelText(/subject/i), {
      target: { value: "Error Subject" }
    });
    fireEvent.change(screen.getByLabelText(/message/i), {
      target: { value: "Something went wrong" }
    });

    const spy = vi.spyOn(store, "dispatch");

    fireEvent.submit(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith(
        setError({
          errorMessage: "Server error",
          success: false
        })
      );
    });
  });

  it("disables username and email fields when authenticated", () => {
    store.dispatch(
      setUser({
        isAuthenticated: true,
        username: "authuser",
        email: "auth@example.com"
      })
    );

    renderWithStore();

    expect(screen.getByLabelText(/username/i)).toHaveValue("authuser");
    expect(screen.getByLabelText(/username/i)).toBeDisabled();

    expect(screen.getByLabelText(/email/i)).toHaveValue("auth@example.com");
    expect(screen.getByLabelText(/email/i)).toBeDisabled();
  });
});

describe("ContactForm address and sending", () => {
  let fetchMock;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.spyOn(global, "fetch");
  });

  const fill = (email) => {
    fireEvent.change(screen.getByLabelText("Name:"), {
      target: { value: "John Doe" }
    });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: email }
    });
    fireEvent.change(screen.getByLabelText(/subject/i), {
      target: { value: "Subject" }
    });
    fireEvent.change(screen.getByLabelText(/message/i), {
      target: { value: "Test message" }
    });
  };

  beforeEach(() => {
    store.dispatch(
      setUser({ isAuthenticated: false, username: "", email: "" })
    );
    store.dispatch(clearError());
  });

  it("lets the server judge the address: an address a regex would refuse is sent", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    renderWithStore();
    fill("first+tag@mail.example.technology");

    fireEvent.submit(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).email).toBe(
      "first+tag@mail.example.technology"
    );
  });

  it("uses the browser's address check on the field", () => {
    renderWithStore();

    expect(screen.getByLabelText(/email/i)).toHaveAttribute("type", "email");
  });

  it("opens the mail program on the address it shows", () => {
    renderWithStore();

    expect(
      screen.getByRole("link", { name: "therizzquiz@gmail.com" })
    ).toHaveAttribute("href", "mailto:therizzquiz@gmail.com");
  });

  it("sends one message when the form is submitted twice", async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderWithStore();
    fill("jane@example.com");
    const form = screen.getByRole("button", { name: /send message/i });

    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(form).toHaveAttribute("aria-busy", "true");
  });
});

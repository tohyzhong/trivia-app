import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import store from "../src/redux/store";
import { clearError, setError } from "../src/redux/errorSlice";
import ErrorPopup from "../src/components/authentication/subcomponents/ErrorPopup";

const renderPopup = (message) =>
  render(
    <Provider store={store}>
      <ErrorPopup message={message} />
    </Provider>
  );

beforeEach(() => {
  vi.useFakeTimers();
  store.dispatch(clearError());
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ErrorPopup", () => {
  it("announces its message to a screen reader", () => {
    renderPopup("Could not save");

    expect(screen.getByRole("alert")).toHaveTextContent("Could not save");
  });

  it("can be closed with the keyboard-reachable Close button", () => {
    store.dispatch(
      setError({ errorMessage: "Could not save", success: false })
    );
    renderPopup("Could not save");

    fireEvent.click(screen.getByRole("button", { name: /close/i }));

    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("stays for 5 seconds, long enough to read, then goes away", () => {
    store.dispatch(
      setError({ errorMessage: "Could not save", success: false })
    );
    renderPopup("Could not save");

    act(() => vi.advanceTimersByTime(4999));
    expect(store.getState().error.errorMessage).toBe("Could not save");
    act(() => vi.advanceTimersByTime(1));

    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("waits while the pointer is over it", () => {
    store.dispatch(
      setError({ errorMessage: "Could not save", success: false })
    );
    renderPopup("Could not save");
    const popup = screen.getByRole("alert");

    fireEvent.mouseEnter(popup);
    act(() => vi.advanceTimersByTime(60000));
    expect(store.getState().error.errorMessage).toBe("Could not save");

    fireEvent.mouseLeave(popup);
    act(() => vi.advanceTimersByTime(5000));
    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("waits while keyboard focus is inside it", () => {
    store.dispatch(
      setError({ errorMessage: "Could not save", success: false })
    );
    renderPopup("Could not save");
    const close = screen.getByRole("button", { name: /close/i });

    act(() => close.focus());
    act(() => vi.advanceTimersByTime(60000));
    expect(store.getState().error.errorMessage).toBe("Could not save");

    act(() => close.blur());
    act(() => vi.advanceTimersByTime(5000));
    expect(store.getState().error.errorMessage).toBeNull();
  });

  it("gives focus back to what had it before the message opened, when Close is pressed", () => {
    store.dispatch(
      setError({ errorMessage: "Could not save", success: false })
    );
    render(
      <Provider store={store}>
        <button>Save</button>
      </Provider>
    );
    const save = screen.getByRole("button", { name: "Save" });
    act(() => save.focus());
    // The message opens while Save has focus.
    render(
      <Provider store={store}>
        <ErrorPopup message="Could not save" />
      </Provider>
    );

    // A real click moves focus to the button first.
    const close = screen.getByRole("button", { name: /close/i });
    act(() => close.focus());
    fireEvent.click(close);

    expect(save).toHaveFocus();
  });

  it("shows nothing for an empty message and a toast once a message arrives", () => {
    const { rerender } = renderPopup("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(
      <Provider store={store}>
        <ErrorPopup message="Now there is one" />
      </Provider>
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Now there is one");
  });
});

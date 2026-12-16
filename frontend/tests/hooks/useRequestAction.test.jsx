import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import { useRequestAction } from "../../src/hooks/useRequestAction";
import ActionButton from "../../src/components/ActionButton";

const jsonReply = (status, body) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

const Harness = ({ onDone }) => {
  const { busy, send } = useRequestAction();
  return (
    <ActionButton
      busy={busy}
      onClick={async () =>
        onDone(
          await send("/api/thing", {
            method: "PUT",
            body: { a: 1 },
            success: (data) => data.message,
            fallback: "Please try again.",
            failure: "Could not do it"
          })
        )
      }
    >
      Do it
    </ActionButton>
  );
};

const renderHarness = (onDone = vi.fn()) => {
  render(
    <Provider store={store}>
      <Harness onDone={onDone} />
    </Provider>
  );
  return onDone;
};

describe("useRequestAction", () => {
  beforeEach(() => {
    store.dispatch(clearError());
    global.fetch = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it("sends the request and shows the success message", async () => {
    global.fetch.mockReturnValue(jsonReply(200, { message: "Done." }));
    const onDone = renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Do it" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith(true));
    expect(store.getState().error).toMatchObject({
      errorMessage: "Done.",
      success: true
    });
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/thing$/);
    expect(init).toMatchObject({
      method: "PUT",
      body: JSON.stringify({ a: 1 })
    });
  });

  it("shows the server's reason after the failure wording", async () => {
    global.fetch.mockReturnValue(jsonReply(409, { message: "Already sent." }));
    const onDone = renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Do it" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith(false));
    expect(store.getState().error).toMatchObject({
      errorMessage: "Could not do it: Already sent.",
      success: false
    });
  });

  it("sends one request for a double click and disables the button meanwhile", async () => {
    let release;
    global.fetch.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve(jsonReply(200, { message: "Done." }));
      })
    );
    renderHarness();
    const button = screen.getByRole("button", { name: "Do it" });

    fireEvent.click(button);
    fireEvent.click(button);

    // Dimmed and inert, but not `disabled`: the keyboard focus stays on it.
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
  });

  it("keeps a server error's own wording from the player", async () => {
    global.fetch.mockReturnValue(
      jsonReply(500, { message: "MongoServerError: E11000 duplicate key" })
    );
    renderHarness();

    fireEvent.click(screen.getByRole("button", { name: "Do it" }));

    await waitFor(() =>
      expect(store.getState().error.errorMessage).toBe(
        "Could not do it: Please try again."
      )
    );
  });
});

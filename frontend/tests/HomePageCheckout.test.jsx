import "@testing-library/jest-dom";
import React from "react";
import { act, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../src/redux/store.tsx";
import { setUser } from "../src/redux/userSlice.tsx";
import { setCurrency } from "../src/redux/lobbySlice.tsx";
import HomePage from "../src/components/homepage/HomePage.tsx";
import {
  markCheckoutStarted,
  pendingCheckoutBalance
} from "../src/utils/pendingCheckout.ts";

const POLL_DELAY = 1500;
const PENDING_MESSAGE =
  "Payment received; your coins may take a minute to appear";

const profile = (currency) => ({
  ok: true,
  json: async () => ({ username: "buyer", currency })
});
const serverError = {
  ok: false,
  status: 500,
  json: async () => ({ message: "Server error" })
};

// Replies to the profile requests in order; the last one repeats.
const replies = (...answers) => {
  answers.forEach((answer, index) =>
    index === answers.length - 1
      ? global.fetch.mockResolvedValue(answer)
      : global.fetch.mockResolvedValueOnce(answer)
  );
};

const returnPage = (
  <Provider store={store}>
    <MemoryRouter initialEntries={["/?shopSuccess=1"]}>
      <HomePage />
    </MemoryRouter>
  </Provider>
);

const renderReturnPage = async () => {
  let view;
  await act(async () => {
    view = render(returnPage);
  });
  return view;
};

const advance = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const shown = () => store.getState().error;

beforeEach(() => {
  vi.useFakeTimers();
  global.fetch = vi.fn();
  sessionStorage.clear();
  store.dispatch({ type: "error/clearError" });
  store.dispatch(setUser({ username: "buyer", role: "user" }));
  store.dispatch(setCurrency(100));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Return from checkout", () => {
  beforeEach(() => markCheckoutStarted(100));

  it("shows the new balance and the toast when coins arrived", async () => {
    replies(profile(600));

    await renderReturnPage();

    expect(store.getState().lobby.currency).toBe(600);
    expect(shown()).toMatchObject({
      errorMessage: "Purchase Successful!",
      success: true
    });
    expect(pendingCheckoutBalance()).toBeNull();
  });

  it("waits for a payment confirmation that arrives after the redirect", async () => {
    replies(profile(100), profile(600));

    await renderReturnPage();
    expect(shown().errorMessage).toBeNull();
    await advance(POLL_DELAY);

    expect(store.getState().lobby.currency).toBe(600);
    expect(shown().errorMessage).toBe("Purchase Successful!");
  });

  it("keeps checking after a request fails", async () => {
    replies(serverError, profile(600));

    await renderReturnPage();
    await advance(POLL_DELAY);

    expect(shown().errorMessage).toBe("Purchase Successful!");
  });

  it("says the coins may be late when the balance never changes, right after the last check", async () => {
    replies(profile(100));

    await renderReturnPage();
    await advance(POLL_DELAY * 4);

    expect(global.fetch).toHaveBeenCalledTimes(5);
    expect(shown()).toMatchObject({ errorMessage: PENDING_MESSAGE });
    expect(pendingCheckoutBalance()).toBe(100);
  });

  it("shows the failure, and keeps the checkout pending, when every check fails", async () => {
    replies(serverError);

    await renderReturnPage();
    await advance(POLL_DELAY * 4);

    expect(shown()).toMatchObject({
      errorMessage: "Server error",
      success: false
    });
    expect(pendingCheckoutBalance()).toBe(100);
  });
});

describe("Leaving and returning during the check", () => {
  beforeEach(() => markCheckoutStarted(100));

  it("never stores a balance the server did not send", async () => {
    replies({ ok: true, json: async () => ({ username: "buyer" }) });

    await renderReturnPage();
    await advance(POLL_DELAY * 4);

    expect(store.getState().lobby.currency).toBe(100);
  });

  it("stops quietly when the page is left mid-check", async () => {
    replies(profile(100), profile(600));
    const view = await renderReturnPage();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    view.unmount();
    await advance(POLL_DELAY * 4);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(shown().errorMessage).toBeNull();
    expect(pendingCheckoutBalance()).toBe(100);
  });

  it("starts checking when the user is known only after the page opens", async () => {
    store.dispatch(setUser({ username: "", role: "user" }));
    replies(profile(600));
    await renderReturnPage();
    expect(global.fetch).not.toHaveBeenCalled();

    await act(async () => {
      store.dispatch(setUser({ username: "buyer", role: "user" }));
    });

    expect(shown().errorMessage).toBe("Purchase Successful!");
  });

  it("shows the toast once, not again on a reload", async () => {
    replies(profile(600));
    await renderReturnPage();
    store.dispatch({ type: "error/clearError" });

    await renderReturnPage();

    expect(shown().errorMessage).toBeNull();
  });
});

describe("Opening the home page other than by the success return", () => {
  it("leaves a pending checkout unchecked and unannounced", async () => {
    markCheckoutStarted(100);
    replies(profile(600));

    await act(async () => {
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={["/"]}>
            <HomePage />
          </MemoryRouter>
        </Provider>
      );
    });

    expect(global.fetch).not.toHaveBeenCalled();
    expect(shown().errorMessage).toBeNull();
    expect(pendingCheckoutBalance()).toBe(100);
  });
});

describe("Opening the return address without a checkout", () => {
  it("shows no toast and loads nothing when no checkout was started from this tab", async () => {
    replies(profile(600));

    await renderReturnPage();

    expect(global.fetch).not.toHaveBeenCalled();
    expect(shown().errorMessage).toBeNull();
  });

  it("ignores a checkout started more than half an hour ago", async () => {
    markCheckoutStarted(100);
    vi.setSystemTime(Date.now() + 31 * 60 * 1000);
    replies(profile(600));

    await renderReturnPage();

    expect(global.fetch).not.toHaveBeenCalled();
    expect(shown().errorMessage).toBeNull();
  });
});

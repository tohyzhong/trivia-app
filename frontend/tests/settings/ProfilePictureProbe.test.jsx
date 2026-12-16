import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import ProfilePictureChange from "../../src/components/settingspage/ProfilePictureChange.tsx";

const reply = (status, body = {}) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
    clone: () => ({ text: () => Promise.resolve(JSON.stringify(body)) })
  });

// jsdom never loads images: an address ending in ".bad" fails, every other one loads.
const stubImages = () =>
  vi.stubGlobal(
    "Image",
    class {
      set src(url) {
        setTimeout(
          () => (url.endsWith(".bad") ? this.onerror?.() : this.onload?.()),
          0
        );
      }
    }
  );

const renderChange = (onChanged = vi.fn()) => {
  render(
    <Provider store={store}>
      <ProfilePictureChange username="ann" onChanged={onChanged} />
    </Provider>
  );
  return onChanged;
};

const type = (value) =>
  fireEvent.change(screen.getByLabelText("New Profile Picture URL:"), {
    target: { value }
  });

beforeEach(() => {
  store.dispatch(clearError());
  stubImages();
  global.fetch = vi.fn(() => reply(200, {}));
});
afterEach(() => vi.unstubAllGlobals());

describe("ProfilePictureChange", () => {
  it("saves the address without the spaces around it", async () => {
    const onChanged = renderChange();
    type("  https://i.imgur.com/a.png  ");
    await screen.findByAltText("Preview");

    fireEvent.click(
      screen.getByRole("button", { name: /Update Profile Picture/ })
    );

    await waitFor(() =>
      expect(onChanged).toHaveBeenCalledWith("https://i.imgur.com/a.png")
    );
    const [, init] = global.fetch.mock.calls[0];
    expect(JSON.parse(init.body).profilePictureUrl).toBe(
      "https://i.imgur.com/a.png"
    );
  });

  it("does not save an address edited after the last one loaded, until the new one loads", async () => {
    renderChange();
    type("https://i.imgur.com/a.png");
    await screen.findByAltText("Preview");

    type("https://i.imgur.com/b.bad");
    await screen.findByText(/Could not load image from provided URL/);
    fireEvent.click(
      screen.getByRole("button", { name: /Update Profile Picture/ })
    );

    expect(store.getState().error.errorMessage).toBe(
      "Please enter a valid image URL"
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("sends one request for a double click", async () => {
    let finish;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(reply(200, {}));
        })
    );
    renderChange();
    type("https://i.imgur.com/a.png");
    await screen.findByAltText("Preview");
    const button = screen.getByRole("button", {
      name: /Update Profile Picture/
    });

    fireEvent.click(button);
    fireEvent.click(button);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect(store.getState().error.success).toBe(true));
  });

  it("tells the player when the address cannot be loaded", async () => {
    renderChange();

    type("https://i.imgur.com/x.bad");

    expect(
      await screen.findByText(/Could not load image from provided URL/)
    ).toBeInTheDocument();
  });

  it("asks the player to wait, not that the address is invalid, while the picture is still loading", () => {
    renderChange();
    type("https://i.imgur.com/a.png");

    fireEvent.click(
      screen.getByRole("button", { name: /Update Profile Picture/ })
    );

    expect(store.getState().error.errorMessage).toBe(
      "Wait for the image preview to load."
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("saves from the keyboard with Enter in the address field", async () => {
    renderChange();
    type("https://i.imgur.com/a.png");
    await screen.findByAltText("Preview");

    fireEvent.submit(screen.getByLabelText("New Profile Picture URL:"));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
  });
});

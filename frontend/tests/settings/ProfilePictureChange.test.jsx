import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import ProfilePictureChange from "../../src/components/settingspage/ProfilePictureChange.tsx";
import {
  jsonReply,
  pictureFile,
  stubPictureApis,
  textOf,
  UPLOAD_REFUSALS
} from "../pictureStubs";

const SAVED = `/api/pictures/${"b".repeat(64)}.webp`;

let pictures;

beforeEach(() => {
  store.dispatch(clearError());
  pictures = stubPictureApis();
  global.fetch = vi.fn(() => jsonReply(201, { picture: SAVED }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const Card = () => {
  const [picture, setPicture] = useState("");
  return (
    <Provider store={store}>
      <ProfilePictureChange
        username="ann"
        picture={picture}
        onChanged={setPicture}
      />
    </Provider>
  );
};

const choose = async (file = pictureFile()) => {
  render(<Card />);
  fireEvent.change(screen.getByLabelText("Choose a photo file"), {
    target: { files: [file] }
  });
  return screen.findByRole("dialog", { name: "Adjust your photo" });
};

const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
const zoom = () => screen.getByRole("slider", { name: "Zoom" });
const photo = () => screen.getByRole("application", { name: "Photo position" });
const press = (key, times = 1) => {
  for (let i = 0; i < times; i += 1) fireEvent.keyDown(photo(), { key });
};

// The square of the 1000 by 500 photo that was painted onto the 256 by 256 picture.
const savedSquare = async () => {
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  const call = pictures.drawImage.mock.calls.find((args) => args.length === 9);
  expect(call[0]).toBe(pictures.bitmap);
  expect(call.slice(5)).toEqual([0, 0, 256, 256]);
  return call.slice(1, 5);
};

describe("changing the profile picture", () => {
  it("asks for a photo, not for an address", () => {
    render(<Card />);

    expect(
      screen.getByRole("button", { name: "Choose a photo" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("uploads the middle of the photo at 256 by 256 and shows the saved picture", async () => {
    await choose();

    save();

    // The shorter side is 500, so the middle square starts 250 from the left.
    expect(await savedSquare()).toEqual([250, 0, 500, 500]);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe("http://api.test/api/pictures/profile");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      "Content-Type": "image/jpeg",
      "x-csrf-token": "test-csrf-token"
    });
    expect(await textOf(init.body)).toBe("256x256");
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "ann" })).toHaveAttribute(
        "src",
        `http://api.test${SAVED}`
      )
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(store.getState().error.success).toBe(true);
  });

  it("zooms with the slider and moves the photo with the arrow keys", async () => {
    await choose();

    fireEvent.change(zoom(), { target: { value: "2" } });
    press("ArrowRight");
    press("ArrowDown");
    save();

    // Zoomed twice the square is 250, centred at (375, 125); one press moves a tenth of it, and
    // moving the photo right and down shows what was left of and above the square.
    expect(await savedSquare()).toEqual([350, 100, 250, 250]);
  });

  it("zooms with the plus and minus keys", async () => {
    await choose();

    press("+", 5);
    press("-");
    save();

    // Each press is a quarter: 1 + 5 quarters - 1 quarter = 2.
    expect(await savedSquare()).toEqual([375, 125, 250, 250]);
  });

  it("moves the photo as far as it is dragged", async () => {
    await choose();
    fireEvent.change(zoom(), { target: { value: "2" } });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      width: 250
    });
    const drag = (type, x, y) =>
      fireEvent(
        photo(),
        new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
      );

    drag("pointerdown", 100, 100);
    drag("pointermove", 150, 80);
    drag("pointerup", 150, 80);
    drag("pointermove", 300, 300);
    save();

    // The frame is 250 wide on screen for 250 of the photo: 50 right and 20 up, then let go.
    expect(await savedSquare()).toEqual([325, 145, 250, 250]);
  });

  it("stops at the edge of the photo", async () => {
    await choose();

    press("ArrowLeft", 20);
    press("ArrowUp", 3);
    press("ArrowRight");
    save();

    // Twenty presses reach the right edge (500); one press back is 50 of it.
    expect(await savedSquare()).toEqual([450, 0, 500, 500]);
  });

  it.each([
    ["Cancel", () => fireEvent.click(screen.getByText("Cancel"))],
    ["Escape", () => fireEvent(screen.getByRole("dialog"), new Event("cancel"))]
  ])("closes without uploading on %s", async (_, close) => {
    await choose();

    close();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each(UPLOAD_REFUSALS)(
    "keeps the chosen square and says why after a %i",
    async (status, message, shown) => {
      global.fetch = vi.fn(() => jsonReply(status, { message }));
      await choose();
      press("+", 4);

      save();

      const dialog = screen.getByRole("dialog");
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(shown);
      expect(zoom()).toHaveValue("2");

      global.fetch = vi.fn(() => jsonReply(201, { picture: SAVED }));
      save();

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    }
  );

  it("drops the refusal with the dialog", async () => {
    global.fetch = vi.fn(() => jsonReply(500, { message: "Server error" }));
    await choose();
    save();
    await screen.findByRole("alert");

    fireEvent.click(screen.getByText("Cancel"));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so when the file cannot be read as a picture", async () => {
    render(<Card />);

    fireEvent.change(screen.getByLabelText("Choose a photo file"), {
      target: { files: [pictureFile("notes.txt", "text/plain")] }
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That file is too big or is not a picture. Choose a different photo."
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("uploads once however often Save is pressed", async () => {
    let finish;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(jsonReply(201, { picture: SAVED }));
        })
    );
    await choose();

    save();
    save();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    save();
    fireEvent.click(screen.getByText("Cancel"));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
  });
});

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import store from "../../src/redux/store";
import { setUser } from "../../src/redux/userSlice";
import { clearError } from "../../src/redux/errorSlice";
import KnowledgeQuestionSubmissionForm from "../../src/components/questionrequest/KnowledgeQuestionSubmissionForm.tsx";
import {
  jsonReply,
  pictureFile,
  stubPictureApis,
  textOf,
  UPLOAD_REFUSALS
} from "../pictureStubs";

const SAVED = `/api/pictures/${"c".repeat(64)}.webp`;
const UPLOAD = "http://api.test/api/pictures/question";
const SUBMIT = "http://api.test/api/questions/requestknowledge";

let pictures;
let replies;

const serve = (url) => replies[url]();
const called = () => global.fetch.mock.calls.map(([url]) => url);

beforeEach(() => {
  store.dispatch(clearError());
  store.dispatch(setUser({ username: "me", role: "user", gameBan: false }));
  pictures = stubPictureApis();
  replies = {
    [UPLOAD]: () => jsonReply(201, { picture: SAVED }),
    [SUBMIT]: () => jsonReply(201, {})
  };
  global.fetch = vi.fn(serve);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const show = () =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <KnowledgeQuestionSubmissionForm />
      </MemoryRouter>
    </Provider>
  );

const choose = (file = pictureFile("meme.png")) =>
  fireEvent.change(screen.getByLabelText("Choose a picture file"), {
    target: { files: [file] }
  });
const preview = () =>
  screen.findByRole("img", { name: "Preview of the chosen picture" });
const type = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: /Submit/ }));
const lastToast = () => store.getState().error.errorMessage;

const filled = async () => {
  show();
  choose();
  await preview();
  type("Answer:", "  Doge  ");
  fireEvent.click(screen.getByLabelText(/I have the right to use it/));
  type("Source link", "https://example.com/doge");
};

describe("the picture of a submitted knowledge question", () => {
  it("is required", () => {
    show();
    type("Answer:", "Doge");

    submit();

    expect(lastToast()).toBe("Choose a picture for the question.");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([
    [{ width: 1000, height: 500 }, "800x400"],
    [{ width: 600, height: 300 }, "600x300"],
    // The height is over by more than the width, so it decides the scale: 1600 / 4000.
    [{ width: 1000, height: 4000 }, "400x1600"]
  ])(
    "is shrunk to fit 800 by 1600 (%o), uploaded, and named in the question",
    async (size, sentSize) => {
      vi.restoreAllMocks();
      pictures = stubPictureApis(size);
      await filled();
      expect(screen.getByText("meme.png")).toBeInTheDocument();
      type("Difficulty (1-5):", "2");

      submit();

      await waitFor(() => expect(lastToast()).toBe("Question submitted!"));
      expect(called()).toEqual([UPLOAD, SUBMIT]);
      const [upload, question] = global.fetch.mock.calls.map(([, i]) => i);
      expect(upload.headers).toEqual({
        "Content-Type": "image/jpeg",
        "x-csrf-token": "test-csrf-token"
      });
      expect(await textOf(upload.body)).toBe(sentSize);
      const [width, height] = sentSize.split("x").map(Number);
      expect(pictures.drawImage).toHaveBeenCalledWith(
        pictures.bitmap,
        0,
        0,
        size.width,
        size.height,
        0,
        0,
        width,
        height
      );
      expect(JSON.parse(question.body)).toEqual({
        question: SAVED,
        answer: "Doge",
        difficulty: 2,
        createdBy: "me",
        rights: { confirmed: true, source: "https://example.com/doge" }
      });
      // The form is emptied for the next question.
      expect(screen.queryByText("meme.png")).not.toBeInTheDocument();
    }
  );

  it("is not uploaded while the rest of the form is wrong", async () => {
    await filled();
    type("Answer:", " ");

    submit();

    expect(lastToast()).toBe("Answer is required");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each(UPLOAD_REFUSALS)(
    "stays in the form with the answer after a %i, and Submit tries again",
    async (status, message, shown) => {
      const accept = replies[UPLOAD];
      replies[UPLOAD] = () => jsonReply(status, { message });
      await filled();

      submit();

      expect(await screen.findByText(shown)).toBeInTheDocument();
      expect(called()).toEqual([UPLOAD]);
      expect(screen.getByLabelText("Answer:")).toHaveValue("  Doge  ");
      expect(screen.getByText("meme.png")).toBeInTheDocument();

      replies[UPLOAD] = accept;
      submit();

      await waitFor(() => expect(lastToast()).toBe("Question submitted!"));
      expect(screen.queryByText(shown)).not.toBeInTheDocument();
    }
  );

  it("is uploaded once when the question has to be sent again", async () => {
    replies[SUBMIT] = () => jsonReply(400, { message: "Already asked." });
    await filled();
    submit();
    await waitFor(() => expect(lastToast()).toBe("Already asked."));

    replies[SUBMIT] = () => jsonReply(201, {});
    submit();

    await waitFor(() => expect(lastToast()).toBe("Question submitted!"));
    expect(called()).toEqual([UPLOAD, SUBMIT, SUBMIT]);
  });

  it("is uploaded once for a double click", async () => {
    await filled();

    submit();
    submit();

    await waitFor(() => expect(lastToast()).toBe("Question submitted!"));
    expect(called()).toEqual([UPLOAD, SUBMIT]);
  });

  it("is refused at once when the file is not a picture", async () => {
    await filled();

    choose(pictureFile("notes.txt", "text/plain"));

    expect(await screen.findByText(/is not a picture/)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

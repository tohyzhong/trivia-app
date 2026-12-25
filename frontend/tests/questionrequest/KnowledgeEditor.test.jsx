import "@testing-library/jest-dom";
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import KnowledgeEditor from "../../src/components/questionrequest/admin/KnowledgeEditor";
import { jsonReply, pictureFile, stubPictureApis } from "../pictureStubs";

const SAVED = `/api/pictures/${"d".repeat(64)}.webp`;
const question = {
  _id: "7",
  question: "https://img.example/earth.jpg",
  correctOption: "Earth",
  difficulty: 2,
  createdBy: "user2",
  type: "knowledge"
};

const show = (stored = question) => {
  const onSave = vi.fn();
  const onCancel = vi.fn();
  render(
    <KnowledgeEditor
      question={stored}
      busy={false}
      onSave={onSave}
      onCancel={onCancel}
    />
  );
  return { onSave, onCancel };
};
const choose = () =>
  fireEvent.change(screen.getByLabelText("Choose a picture file"), {
    target: { files: [pictureFile("mars.png")] }
  });
const preview = () =>
  screen.findByRole("img", { name: "Preview of the chosen picture" });
const save = () => fireEvent.click(screen.getByText("Save"));
const answer = () => screen.getByRole("textbox", { name: "Answer:" });
const CLAIM = { confirmed: true, source: "https://example.com/mars" };
const claim = () => {
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByLabelText("Source link"), {
    target: { value: CLAIM.source }
  });
};

beforeEach(() => {
  stubPictureApis();
  global.fetch = vi.fn(() => jsonReply(201, { picture: SAVED }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("KnowledgeEditor", () => {
  it("starts from the question's picture, difficulty and answer", () => {
    show({ ...question, question: SAVED });

    expect(
      screen.getByRole("img", { name: "Current picture" })
    ).toHaveAttribute("src", `http://api.test${SAVED}`);
    expect(screen.getByRole("spinbutton")).toHaveValue(2);
    expect(screen.getByRole("textbox")).toHaveValue("Earth");
  });

  it("keeps the stored picture, without uploading, when no other was chosen", async () => {
    const { onSave } = show();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Mars" }
    });
    fireEvent.change(screen.getByRole("spinbutton"), {
      target: { value: "4" }
    });

    save();

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledExactlyOnceWith({
        ...question,
        correctOption: "Mars",
        difficulty: 4
      })
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("uploads a replacement picture and saves its path", async () => {
    const { onSave } = show();
    choose();
    await preview();
    claim();

    save();

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledExactlyOnceWith(
        { ...question, question: SAVED },
        undefined,
        CLAIM
      )
    );
    expect(global.fetch.mock.calls[0][0]).toBe(
      "http://api.test/api/pictures/question"
    );
  });

  it("saves nothing and keeps the draft when the replacement is refused", async () => {
    global.fetch = vi.fn(() => jsonReply(415, { message: "Not a picture." }));
    const { onSave } = show();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Mars" }
    });
    choose();
    await preview();
    claim();

    save();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Not a picture."
    );
    expect(onSave).not.toHaveBeenCalled();
    expect(answer()).toHaveValue("Mars");
    expect(
      screen.getByRole("img", { name: "Preview of the chosen picture" })
    ).toBeInTheDocument();
  });

  it("says so in place of a current picture that does not load", () => {
    show();

    fireEvent.error(screen.getByRole("img", { name: "Current picture" }));

    expect(screen.getByText("Image unavailable")).toBeInTheDocument();
  });

  it("closes without saving or uploading on Cancel", async () => {
    const { onSave, onCancel } = show();
    choose();
    await preview();

    fireEvent.click(screen.getByText("Cancel"));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

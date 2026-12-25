import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act, waitFor } from "@testing-library/react";
import { pictureFile, stubPictureApis } from "../pictureStubs";
import store from "../../src/redux/store";
import { clearError } from "../../src/redux/errorSlice";
import {
  callsTo,
  json,
  openQueue,
  queueOf,
  renderWithProviders,
  signInAdmin,
  waitingClassic
} from "./adminDashboardHarness";

const classic = { ...waitingClassic, approved: false };
const knowledge = {
  _id: "7",
  question: "https://img.example/earth.jpg",
  correctOption: "Earth",
  difficulty: 2,
  createdBy: "user2",
  type: "knowledge"
};

const openClassic = async () => {
  await openQueue([classic]);
  global.fetch.mockResolvedValue(json({}));
};

const toast = () => store.getState().error.errorMessage;

// The detail panel's own form fields, in the order the panel draws them.
const editorNumbers = () =>
  document.querySelectorAll(".question-details-request input[type=number]");

const openEditor = async (question) => {
  fireEvent.click(await screen.findByText(question.question));
  fireEvent.click(await screen.findByText(/Edit/));
  return screen.findByText("Save");
};

beforeEach(() => {
  signInAdmin();
  store.dispatch(clearError());
});

describe("the difficulty box in the waiting grid", () => {
  it("can be emptied, so another number can be typed", async () => {
    await openClassic();
    // The grid redraws its cells on every change: ask for the box again each time.
    const box = () => screen.getByRole("spinbutton");

    fireEvent.change(box(), { target: { value: "" } });

    expect(box()).toHaveValue(null);
    fireEvent.change(box(), { target: { value: "4" } });
    expect(box()).toHaveValue(4);
  });

  it.each([
    ["2.5", "a fraction"],
    ["", "nothing"]
  ])("does not approve with %j (%s) as the difficulty", async (text) => {
    await openClassic();
    fireEvent.change(screen.getByRole("spinbutton"), {
      target: { value: text }
    });

    fireEvent.click(screen.getByText("Approve"));

    expect(callsTo("/approve-")).toHaveLength(0);
    expect(toast()).toBe("Difficulty must be a whole number.");
  });

  it("approves with a whole number the moderator typed", async () => {
    await openClassic();
    fireEvent.change(screen.getByRole("spinbutton"), {
      target: { value: "4" }
    });

    fireEvent.click(screen.getByText("Approve"));
    await act(async () => {});

    expect(JSON.parse(callsTo("/approve-")[0][1].body)).toEqual({
      category: "General",
      difficulty: 4,
      __v: 0
    });
  });
});

describe("saving an edited question", () => {
  const edit = async (change) => {
    await openClassic();
    await openEditor(classic);
    change();
    fireEvent.click(screen.getByText("Save"));
    await act(async () => {});
  };

  it.each([
    [
      "a fractional difficulty",
      () => fireEvent.change(editorNumbers()[0], { target: { value: "2.5" } }),
      "Difficulty must be a whole number."
    ],
    [
      "a fractional correct option",
      () => fireEvent.change(editorNumbers()[1], { target: { value: "2.5" } }),
      "Correct option must be a whole number between 1 and 4."
    ],
    [
      "a blank option",
      () =>
        fireEvent.change(
          document.querySelectorAll(
            ".question-details-request input[type=text]"
          )[0],
          { target: { value: "   " } }
        ),
      "Every option needs text."
    ],
    [
      "a question of only spaces",
      () =>
        fireEvent.change(
          document.querySelector(".question-details-request textarea"),
          {
            target: { value: "   " }
          }
        ),
      "Question is required."
    ]
  ])("sends nothing for %s", async (_, change, message) => {
    await edit(change);

    expect(callsTo("/update-")).toHaveLength(0);
    expect(toast()).toBe(message);
  });

  it("sends an edit that is valid", async () => {
    await edit(() =>
      fireEvent.change(editorNumbers()[0], { target: { value: "3" } })
    );

    expect(callsTo("/update-classic/2")).toHaveLength(1);
    expect(JSON.parse(callsTo("/update-classic/2")[0][1].body).difficulty).toBe(
      3
    );
  });
});

describe("the difficulty typed in the grid and a saved edit of the same question", () => {
  it("does not win over the saved value: approving sends the saved difficulty", async () => {
    await openClassic();
    fireEvent.change(screen.getByRole("spinbutton"), {
      target: { value: "4" }
    });
    await openEditor(classic);
    fireEvent.change(editorNumbers()[0], { target: { value: "2" } });
    fireEvent.click(screen.getByText("Save"));
    await act(async () => {});
    expect(callsTo("/update-classic/2")).toHaveLength(1);

    expect(screen.getByRole("spinbutton")).toHaveValue(2);
    fireEvent.click(screen.getByText("Approve"));
    await act(async () => {});

    expect(JSON.parse(callsTo("/approve-")[0][1].body).difficulty).toBe(2);
  });
});

// The answer is the knowledge editor's only text box.
const answerBox = () =>
  document.querySelector(".question-details-request input[type=text]");

describe("saving an edited knowledge question", () => {
  afterEach(() => vi.unstubAllGlobals());

  // Opens the knowledge editor on the one waiting question.
  const openKnowledgeEditor = async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(queueOf([], []))
      .mockResolvedValueOnce(queueOf([knowledge], []))
      .mockResolvedValue(json({}));
    renderWithProviders();
    fireEvent.click((await screen.findAllByText("Knowledge"))[1]);
    await openEditor(knowledge);
  };

  const editKnowledge = async (change) => {
    await openKnowledgeEditor();
    change();
    fireEvent.click(screen.getByText("Save"));
    await act(async () => {});
  };

  it.each([
    [
      "a blank answer",
      () => fireEvent.change(answerBox(), { target: { value: "   " } }),
      "Correct answer is required."
    ],
    [
      "a fractional difficulty",
      () => fireEvent.change(editorNumbers()[0], { target: { value: "2.5" } }),
      "Difficulty must be a whole number."
    ],
    [
      "a difficulty out of range",
      () => fireEvent.change(editorNumbers()[0], { target: { value: "6" } }),
      "Difficulty must be between 1 and 5."
    ]
  ])("sends nothing for %s", async (_, change, message) => {
    await editKnowledge(change);

    expect(callsTo("/update-")).toHaveLength(0);
    expect(toast()).toBe(message);
  });

  it("starts again from the saved question after a cancelled edit", async () => {
    await openKnowledgeEditor();
    fireEvent.change(answerBox(), { target: { value: "Mars" } });
    fireEvent.click(screen.getByText("Cancel"));

    fireEvent.click(await screen.findByText(/Edit/));

    expect(answerBox()).toHaveValue("Earth");
  });

  it("sends an edit with an answer and a whole difficulty, the picture unchanged", async () => {
    await editKnowledge(() =>
      fireEvent.change(editorNumbers()[0], { target: { value: "3" } })
    );

    const [request] = callsTo("/update-knowledge/7");
    expect(JSON.parse(request[1].body)).toMatchObject({
      question: knowledge.question,
      correctOption: "Earth",
      difficulty: 3
    });
  });

  it("saves a replaced picture under its uploaded path", async () => {
    stubPictureApis();
    const saved = `/api/pictures/${"e".repeat(64)}.webp`;
    await openKnowledgeEditor();
    global.fetch.mockResolvedValueOnce(json({ picture: saved }));
    fireEvent.change(screen.getByLabelText("Choose a picture file"), {
      target: { files: [pictureFile()] }
    });
    await screen.findByRole("img", { name: "Preview of the chosen picture" });
    fireEvent.click(screen.getByLabelText(/I have the right to use it/));
    fireEvent.change(screen.getByLabelText("Source link"), {
      target: { value: "HTTPS://Example.com" }
    });

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => expect(callsTo("/update-knowledge/7")).toHaveLength(1));
    const [request] = callsTo("/update-knowledge/7");
    const body = JSON.parse(request[1].body);
    expect(body.question).toBe(saved);
    expect(body.rights).toEqual({
      confirmed: true,
      source: "HTTPS://Example.com"
    });
    // The panel shows the claim as the server stored it, without a reload.
    const link = await screen.findByRole("link", {
      name: "https://example.com/"
    });
    expect(link.closest(".question-details-request")).toHaveTextContent(
      "Rights confirmed by: testuser on"
    );
  });
});

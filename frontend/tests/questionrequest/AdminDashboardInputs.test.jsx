import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";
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
      difficulty: 4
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

const textFields = () =>
  document.querySelectorAll(".question-details-request input[type=text]");

const LOADING_ADDRESS = "https://img.example/earth.jpg?v=2";

describe("saving an edited knowledge question", () => {
  beforeEach(() => {
    // A picture loads unless its address says "broken".
    vi.stubGlobal(
      "Image",
      class {
        set src(address) {
          if (address.includes("broken")) this.onerror?.();
          else this.onload?.();
        }
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // Opens the knowledge editor, applies `change`, lets the picture check finish, and presses Save.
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

  const editKnowledge = async (change, pauseMs = 1000) => {
    await openKnowledgeEditor();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // The check of the address shown on opening already waits on a real timer: type the address
    // again (a different one that loads) so every case starts from a check the test controls.
    fireEvent.change(textFields()[0], { target: { value: LOADING_ADDRESS } });
    change();
    // The picture check waits for typing to pause.
    await act(() => vi.advanceTimersByTimeAsync(pauseMs));
    fireEvent.click(screen.getByText("Save"));
    await act(() => vi.advanceTimersByTimeAsync(0));
  };

  it.each([
    [
      "a picture that does not load",
      () =>
        fireEvent.change(textFields()[0], {
          target: { value: "https://img.example/broken.jpg" }
        }),
      "Please provide a valid image."
    ],
    [
      "a blank answer",
      () => fireEvent.change(textFields()[1], { target: { value: "   " } }),
      "Correct answer is required."
    ],
    [
      "a blank picture address",
      () => fireEvent.change(textFields()[0], { target: { value: "  " } }),
      "Question is required."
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
    fireEvent.change(textFields()[1], { target: { value: "Mars" } });
    fireEvent.click(screen.getByText("Cancel"));

    fireEvent.click(await screen.findByText(/Edit/));

    expect(textFields()[1]).toHaveValue("Earth");
  });

  it("does not save before the picture check has an answer", async () => {
    await editKnowledge(() => {
      fireEvent.change(textFields()[0], {
        target: { value: "https://img.example/just-typed.jpg" }
      });
    }, 0);

    expect(callsTo("/update-")).toHaveLength(0);
    expect(toast()).toBe("Please provide a valid image.");
  });

  it("sends an edit with a loading picture, an answer and a whole difficulty", async () => {
    await editKnowledge(() =>
      fireEvent.change(editorNumbers()[0], { target: { value: "3" } })
    );

    const [request] = callsTo("/update-knowledge/7");
    expect(JSON.parse(request[1].body)).toMatchObject({
      question: LOADING_ADDRESS,
      correctOption: "Earth",
      difficulty: 3
    });
  });
});

describe("checking a knowledge picture", () => {
  let loaded;

  beforeEach(() => {
    loaded = [];
    vi.stubGlobal(
      "Image",
      class {
        set src(address) {
          loaded.push(address);
        }
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const typeAddress = (field, text) =>
    fireEvent.change(field, { target: { value: text } });

  it("loads nothing while a classic question is edited", async () => {
    await openClassic();
    await openEditor(classic);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    typeAddress(
      document.querySelector(".question-details-request textarea"),
      "What is 3 + 3?"
    );
    await act(() => vi.advanceTimersByTimeAsync(2000));

    expect(loaded).toEqual([]);
  });

  it("loads the picture once typing has paused, not once per keystroke", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(queueOf([], []))
      .mockResolvedValueOnce(queueOf([knowledge], []));
    renderWithProviders();
    fireEvent.click((await screen.findAllByText("Knowledge"))[1]);
    await openEditor(knowledge);
    loaded.length = 0;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const field = document.querySelector(
      ".question-details-request input[type=text]"
    );

    typeAddress(field, "https://img.example/m");
    typeAddress(field, "https://img.example/ma");
    typeAddress(field, "https://img.example/mars.jpg");
    await act(() => vi.advanceTimersByTimeAsync(2000));

    expect(loaded).toEqual(["https://img.example/mars.jpg"]);
  });
});

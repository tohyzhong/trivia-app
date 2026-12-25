import "@testing-library/jest-dom";
import React from "react";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { createFakeSocket } from "./fakeSocket";
import {
  MODES,
  button,
  dialog,
  listed,
  noDialog,
  openLobby,
  paths,
  press,
  questions,
  reply,
  sent,
  stubDialog,
  type,
  unsaved
} from "./unsavedSettingsHarness";

let fakeSocket = createFakeSocket();

vi.mock("../../src/context/useSocket", () => ({
  useSocket: () => fakeSocket
}));
vi.mock("../../src/utils/soundManager", () => ({
  playClickSound: vi.fn(),
  switchBackgroundMusic: vi.fn()
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
// Entrance animations start invisible and never run here.
vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      layout: _layout,
      ...props
    }) => <div {...props} />
  },
  AnimatePresence: ({ children }) => children
}));

beforeEach(() => {
  fakeSocket = createFakeSocket({ lobbyId: "L1" });
  stubDialog();
});

afterEach(() => vi.unstubAllGlobals());

describe("Start with settings that are not saved", () => {
  it.each(MODES)("asks first in a %s lobby and sends nothing", async (mode) => {
    await openLobby({ gameType: mode });
    type("Number of Questions:", "5");

    await press("Start");

    expect(dialog()).toHaveAccessibleName("You have unsaved settings");
    expect(listed()).toEqual(["Number of Questions: 10 to 5"]);
    expect(paths()).toEqual([]);
  });

  // Enter held on Start repeats into the dialog: it must land on the choice that changes nothing.
  it("puts the first focus on Keep editing", async () => {
    await openLobby();
    type("Number of Questions:", "5");

    await press("Start");

    expect(button("Keep editing")).toHaveFocus();
  });

  it("lists every change under the form's own label", async () => {
    await openLobby();
    type("Lobby Name:", "Saturday quiz");
    fireEvent.click(screen.getByRole("checkbox", { name: "Public" }));
    type("Time Limit:", "45");
    type("Difficulty:", "");
    fireEvent.click(screen.getByRole("checkbox", { name: "Testing" }));

    await press("Start");

    expect(listed()).toEqual([
      "Lobby Name: Friday quiz to Saturday quiz",
      "Lobby Visibility: Not public to Public",
      "Time Limit: 30 to 45",
      "Difficulty: 3 to empty",
      "Categories: General, Testing to General"
    ]);
  });

  it("counts a cleared name, even for a lobby named like the word shown for it", async () => {
    await openLobby({ named: "empty" });
    type("Lobby Name:", "");

    await press("Start");

    expect(listed()).toEqual(["Lobby Name: empty to empty"]);
    expect(paths()).toEqual([]);
  });

  it("names a knowledge lobby's community switch", async () => {
    await openLobby({ gameType: "solo-knowledge" });
    fireEvent.click(screen.getByRole("checkbox", { name: "Disabled" }));

    await press("Start");

    expect(listed()).toEqual(["Community Mode: Disabled to Enabled"]);
  });

  it.each([
    ["solo-classic", "/api/lobby/updateSettings/L1"],
    ["versus-knowledge", "/api/knowledgelobby/updateSettings/L1"]
  ])(
    "saves a %s lobby, then starts it, on Save and start",
    async (mode, path) => {
      const settings = await openLobby({ gameType: mode });
      type("Number of Questions:", "5");
      await press("Start");

      await press("Save and start", within(dialog()));

      expect(sent()).toEqual([
        {
          path,
          body: { gameSettings: { ...settings, numQuestions: 5 } }
        },
        { path: "/api/lobby/startlobby/L1", body: undefined }
      ]);
      noDialog();
    }
  );

  it("starts only once the save has succeeded", async () => {
    let finish;
    await openLobby({
      save: () => new Promise((resolve) => (finish = resolve))
    });
    type("Number of Questions:", "5");
    await press("Start");

    await press("Save and start", within(dialog()));
    expect(paths()).toEqual(["/api/lobby/updateSettings/L1"]);

    await act(async () => finish(reply(true)));
    expect(paths()).toEqual([
      "/api/lobby/updateSettings/L1",
      "/api/lobby/startlobby/L1"
    ]);
  });

  it("sends one save and one start for a double click on Save and start", async () => {
    await openLobby();
    type("Number of Questions:", "5");
    await press("Start");
    const save = button("Save and start");

    await act(async () => {
      fireEvent.click(save);
      fireEvent.click(save);
    });

    expect(paths()).toEqual([
      "/api/lobby/updateSettings/L1",
      "/api/lobby/startlobby/L1"
    ]);
  });

  it("stays open while the save runs, whatever is pressed", async () => {
    let finish;
    await openLobby({
      save: () => new Promise((resolve) => (finish = resolve))
    });
    type("Number of Questions:", "5");
    await press("Start");
    await press("Save and start", within(dialog()));

    await press("Keep editing", within(dialog()));
    await press("Undo and start", within(dialog()));
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));

    expect(dialog()).toBeInTheDocument();
    expect(questions()).toHaveValue(5);
    await act(async () => finish(reply(true)));
    expect(paths()).toEqual([
      "/api/lobby/updateSettings/L1",
      "/api/lobby/startlobby/L1"
    ]);
  });
});

describe("The other answers to the question", () => {
  it("drops the draft and only starts on Undo and start", async () => {
    await openLobby();
    type("Number of Questions:", "5");
    await press("Start");

    await press("Undo and start", within(dialog()));

    expect(paths()).toEqual(["/api/lobby/startlobby/L1"]);
    expect(questions()).toHaveValue(10);
    noDialog();
  });

  it.each([
    ["Keep editing", () => fireEvent.click(button("Keep editing"))],
    [
      "Escape",
      () => fireEvent(dialog(), new Event("cancel", { cancelable: true }))
    ],
    ["a press outside it", () => fireEvent.mouseDown(dialog())]
  ])("closes on %s and changes nothing", async (_, close) => {
    await openLobby();
    type("Number of Questions:", "5");
    await press("Start");

    await act(async () => {
      close();
    });

    noDialog();
    expect(paths()).toEqual([]);
    expect(questions()).toHaveValue(5);
    await waitFor(() => expect(button("Start")).toHaveFocus());
  });

  // Safari, and Firefox on a Mac, do not focus a button that is clicked.
  it("returns focus to Start where a click does not focus it", async () => {
    await openLobby();
    type("Number of Questions:", "5");
    await act(async () => {
      fireEvent.click(button("Start"));
    });

    await press("Keep editing", within(dialog()));

    await waitFor(() => expect(button("Start")).toHaveFocus());
  });

  it("closes once nothing is unsaved, and stays closed", async () => {
    const settings = await openLobby();
    type("Number of Questions:", "5");
    await press("Start");

    // Another tab of the host saves the settings while the question is open.
    await act(async () =>
      fakeSocket.fire("updateSettings", {
        gameSettings: { ...settings, numQuestions: 5 }
      })
    );

    noDialog();
    await waitFor(() => expect(button("Start")).toHaveFocus());
    type("Number of Questions:", "7");
    noDialog();
  });

  it.each([
    [
      "2 questions",
      () => type("Number of Questions:", "2"),
      "Number of questions must be between 3 and 20 (inclusive)."
    ],
    [
      "no category",
      () => {
        fireEvent.click(screen.getByRole("checkbox", { name: "General" }));
        fireEvent.click(screen.getByRole("checkbox", { name: "Testing" }));
      },
      "Please select at least one category."
    ]
  ])("does not start on a draft with %s", async (_, edit, message) => {
    await openLobby();
    edit();
    await press("Start");

    await press("Save and start", within(dialog()));

    expect(paths()).toEqual([]);
    expect(store.getState().error.errorMessage).toBe(message);
    noDialog();
    expect(unsaved()).toBeVisible();
    await waitFor(() => expect(button("Start")).toHaveFocus());
  });

  // An emptied number field passes the form's own check and is refused by the server.
  it("does not start when the server refuses the save", async () => {
    await openLobby({
      save: () => reply(false, { message: "Invalid number of questions." })
    });
    type("Number of Questions:", "");
    await press("Start");

    await press("Save and start", within(dialog()));

    expect(paths()).toEqual(["/api/lobby/updateSettings/L1"]);
    expect(store.getState().error.errorMessage).toBe(
      "Error saving settings: Invalid number of questions."
    );
    noDialog();
    expect(questions()).toHaveValue(null);
  });

  it("starts at once when nothing is unsaved", async () => {
    await openLobby();

    await press("Start");

    noDialog();
    expect(paths()).toEqual(["/api/lobby/startlobby/L1"]);
  });
});

describe("Start after the server refused the settings", () => {
  it("still asks about them and starts nothing", async () => {
    await openLobby({
      gameType: "coop-classic",
      save: () => ({
        ok: false,
        status: 400,
        json: async () => ({ message: "Refused." })
      })
    });
    await press("Scoring: Points");
    fireEvent.click(screen.getByRole("radio", { name: /^Quick Draw/ }));
    await press("Choose");
    await press("Update Settings");

    await press("Start");

    expect(listed()).toEqual(["Scoring: Points to Quick Draw"]);
    expect(paths()).toEqual(["/api/lobby/updateSettings/L1"]);
  });
});

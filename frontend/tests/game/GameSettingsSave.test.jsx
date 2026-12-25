import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameSettings from "../../src/components/game/gamelobby/GameSettings.tsx";
import { WithDraft } from "./WithDraft";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const SETTINGS = {
  numQuestions: 5,
  timePerQuestion: 20,
  difficulty: 3,
  categories: ["Science"],
  name: "Friday",
  publicVisible: false
};

const renderSettings = (gameType, gameSettings = SETTINGS) =>
  render(
    <Provider store={store}>
      <WithDraft settings={gameSettings}>
        {(draft) => (
          <GameSettings
            lobbyId="L1"
            host="alice"
            gameType={gameType}
            gameSettings={gameSettings}
            draft={draft}
          />
        )}
      </WithDraft>
    </Provider>
  );

const field = (label) =>
  screen.getByText(label).parentElement.querySelector("input");
const type = (label, value) =>
  fireEvent.change(field(label), { target: { value } });
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Update Settings" }));
const sentSettings = () => JSON.parse(fetch.mock.calls[0][1].body).gameSettings;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  );
  store.dispatch(setUser({ username: "alice", verified: true }));
  store.dispatch(
    setLobby({
      lobbyId: "L1",
      categories: ["Science", "Community"],
      powerups: {}
    })
  );
  store.dispatch({ type: "error/clearError" });
});

afterEach(() => vi.unstubAllGlobals());

describe("Saving lobby settings", () => {
  it.each([
    ["solo-classic", "/api/lobby/updateSettings/L1"],
    ["coop-knowledge", "/api/knowledgelobby/updateSettings/L1"],
    ["versus-knowledge", "/api/knowledgelobby/updateSettings/L1"]
  ])("sends the edited settings of a %s lobby to %s", (gameType, path) => {
    renderSettings(gameType);

    type("Lobby Name:", "Saturday");
    save();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe(`http://api.test${path}`);
    expect(fetch.mock.calls[0][1].method).toBe("POST");
    expect(sentSettings()).toEqual({ ...SETTINGS, name: "Saturday" });
  });

  it("saves a knowledge lobby's community mode with no category list", () => {
    // As the server holds them: a knowledge lobby has no categories.
    const held = {
      numQuestions: 5,
      timePerQuestion: 20,
      difficulty: 3,
      name: "Friday",
      publicVisible: true,
      community: false
    };
    renderSettings("coop-knowledge", held);

    fireEvent.click(screen.getByRole("checkbox", { name: "Disabled" }));
    save();

    expect(sentSettings()).toEqual({ ...held, community: true });
  });

  it("tells the host the settings were saved", async () => {
    renderSettings("solo-classic");

    type("Lobby Name:", "Saturday");
    save();

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: "Settings saved successfully.",
        success: true
      })
    );
  });

  it("sends Community as the only category once it is ticked", () => {
    renderSettings("solo-classic");

    fireEvent.click(screen.getByRole("checkbox", { name: "Community" }));
    save();

    expect(sentSettings()).toEqual({
      ...SETTINGS,
      categories: ["Community"]
    });
  });

  it("leaves an emptied number field to the server", () => {
    renderSettings("solo-classic");

    type("Number of Questions:", "");
    save();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.getState().error.errorMessage).toBeNull();
  });

  it.each([
    ["3 questions", "Number of Questions:", "3"],
    ["20 questions", "Number of Questions:", "20"],
    ["5 seconds", "Time Limit:", "5"],
    ["60 seconds", "Time Limit:", "60"],
    ["difficulty 1", "Difficulty:", "1"],
    ["difficulty 5", "Difficulty:", "5"],
    ["a 5 letter name", "Lobby Name:", "a".repeat(5)],
    ["a 30 letter name", "Lobby Name:", "a".repeat(30)]
  ])("sends %s, on the edge of the allowed range", (_, label, value) => {
    renderSettings("solo-classic");

    type(label, value);
    save();

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  const untickScience = () =>
    fireEvent.click(screen.getByRole("checkbox", { name: "Science" }));
  const QUESTIONS = "Number of questions must be between 3 and 20 (inclusive).";
  const TIME = "Time per question must be between 5 and 60 (inclusive).";
  const DIFFICULTY = "Difficulty must be between 1 and 5 (inclusive).";
  const NAME = "Lobby name must be between 5 and 30 characters (inclusive).";

  it.each([
    ["no category", untickScience, "Please select at least one category."],
    ["2 questions", () => type("Number of Questions:", "2"), QUESTIONS],
    ["21 questions", () => type("Number of Questions:", "21"), QUESTIONS],
    ["4 seconds", () => type("Time Limit:", "4"), TIME],
    ["61 seconds", () => type("Time Limit:", "61"), TIME],
    ["difficulty 0", () => type("Difficulty:", "0"), DIFFICULTY],
    ["difficulty 6", () => type("Difficulty:", "6"), DIFFICULTY],
    ["a 4 letter name", () => type("Lobby Name:", "a".repeat(4)), NAME],
    ["a 31 letter name", () => type("Lobby Name:", "a".repeat(31)), NAME]
  ])("refuses %s without calling the server", (_, edit, message) => {
    renderSettings("solo-classic");

    edit();
    save();

    expect(store.getState().error).toMatchObject({
      errorMessage: message,
      success: false
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows why when the server refuses", async () => {
    fetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: "The game has already started." })
    });
    renderSettings("solo-classic");

    type("Lobby Name:", "Saturday");
    save();

    await waitFor(() =>
      expect(store.getState().error).toMatchObject({
        errorMessage: "Error saving settings: The game has already started.",
        success: false
      })
    );
  });
});

describe("Saving the lobby's tick boxes", () => {
  it("sends visibility as a yes or no beside the other settings", () => {
    renderSettings("coop-classic");

    fireEvent.click(screen.getByRole("checkbox", { name: "Public" }));
    save();

    expect(sentSettings()).toEqual({ ...SETTINGS, publicVisible: true });
  });

  it("sends the community choice of a knowledge lobby, which has no categories", () => {
    const knowledge = {
      numQuestions: 5,
      timePerQuestion: 20,
      difficulty: 3,
      community: false,
      name: "Friday",
      publicVisible: false
    };
    renderSettings("solo-knowledge", knowledge);

    fireEvent.click(screen.getByRole("checkbox"));
    save();

    expect(sentSettings()).toEqual({ ...knowledge, community: true });
  });

  it("sends nothing for an untouched lobby stored with Community alone", () => {
    renderSettings("solo-classic", {
      ...SETTINGS,
      categories: ["Community"]
    });

    save();

    expect(fetch).not.toHaveBeenCalled();
  });
});

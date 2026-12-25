import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameSettings from "../../src/components/game/gamelobby/GameSettings.tsx";
import {
  gameDescription,
  rulesetName
} from "../../src/components/game/gamelobby/gameRules.ts";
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

const renderSettings = (settings = SETTINGS, gameType = "versus-classic") =>
  render(
    <Provider store={store}>
      <WithDraft settings={settings}>
        {(draft) => (
          <GameSettings
            lobbyId="L1"
            host="alice"
            gameType={gameType}
            gameSettings={settings}
            draft={draft}
          />
        )}
      </WithDraft>
    </Provider>
  );

const chooseLastStanding = () => {
  fireEvent.click(screen.getByRole("button", { name: /^Scoring:/ }));
  const chooser = within(screen.getByRole("dialog", { name: "Scoring" }));
  fireEvent.click(chooser.getByRole("radio", { name: /^Last Meme Standing/ }));
  fireEvent.click(chooser.getByRole("button", { name: "Choose" }));
};
const lives = () => screen.queryByLabelText("Lives (1 to 5):");
const save = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Update Settings" }));
  });
const sent = () => JSON.parse(fetch.mock.calls.at(-1)[1].body).gameSettings;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  );
  store.dispatch(setUser({ username: "alice", verified: true }));
  store.dispatch(
    setLobby({ lobbyId: "L1", categories: ["Science"], powerups: {} })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("the lives setting", () => {
  it("shows only for Last Meme Standing, at 3 where none is stored", () => {
    renderSettings();
    expect(lives()).not.toBeInTheDocument();

    chooseLastStanding();

    expect(lives()).toHaveValue(3);
  });

  it("saves the number the host types", async () => {
    renderSettings();
    chooseLastStanding();

    fireEvent.change(lives(), { target: { value: "5" } });
    await save();

    expect(sent()).toMatchObject({ ruleset: "lives", lives: 5 });
  });

  it.each(["0", "6"])("does not send %s lives", async (value) => {
    renderSettings({ ...SETTINGS, ruleset: "lives", lives: 3 });

    fireEvent.change(lives(), { target: { value } });
    await save();

    expect(fetch).not.toHaveBeenCalled();
    expect(store.getState().error.errorMessage).toBe(
      "Lives must be between 1 and 5 (inclusive)."
    );
  });
});

describe("the payload of a save", () => {
  const chooseScoring = (name) => {
    fireEvent.click(screen.getByRole("button", { name: /^Scoring:/ }));
    const chooser = within(screen.getByRole("dialog", { name: "Scoring" }));
    fireEvent.click(chooser.getByRole("radio", { name: RegExp(`^${name}`) }));
    fireEvent.click(chooser.getByRole("button", { name: "Choose" }));
  };

  // Update Settings is enabled only once something differs from what is saved.
  const changeDifficulty = () =>
    fireEvent.change(screen.getByLabelText("Difficulty:"), {
      target: { value: "4" }
    });

  it("holds no lives for a Points lobby, even one the host emptied", async () => {
    renderSettings();
    chooseLastStanding();
    fireEvent.change(lives(), { target: { value: "" } });
    chooseScoring("Points");
    changeDifficulty();

    await save();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sent()).not.toHaveProperty("lives");
    expect(store.getState().error.errorMessage).toBe(
      "Settings saved successfully."
    );
  });

  it("holds no lives for a lobby saved as Points before", async () => {
    renderSettings({ ...SETTINGS, ruleset: "points", lives: 4 });
    changeDifficulty();

    await save();

    expect(sent()).not.toHaveProperty("lives");
  });
});

describe("the scoring a lobby type offers", () => {
  const lastMemeStanding = () => {
    fireEvent.click(screen.getByRole("button", { name: /^Scoring:/ }));
    return screen.queryByRole("radio", { name: /^Last Meme Standing/ });
  };

  it("includes Last Meme Standing in a versus lobby", () => {
    renderSettings();

    expect(lastMemeStanding()).toBeInTheDocument();
  });

  it.each(["solo-classic", "coop-classic"])(
    "leaves Last Meme Standing out of a %s lobby",
    (gameType) => {
      renderSettings(SETTINGS, gameType);

      expect(lastMemeStanding()).not.toBeInTheDocument();
      expect(
        screen.getByRole("radio", { name: /^Points/ })
      ).toBeInTheDocument();
    }
  );
});

describe("the rules of Last Meme Standing", () => {
  const rules = () => gameDescription("versus-classic", "lives");
  const text = () => rules().rules.join(" ");

  it("tells lives, sudden death and who wins", () => {
    expect(rulesetName("lives")).toBe("Last Meme Standing");
    expect(text()).toMatch(/loses one life/);
    expect(text()).toMatch(/nobody is right, nobody loses one/);
    expect(text()).toMatch(/at most 5/);
    expect(text()).toMatch(/last one standing wins/);
    expect(text()).toMatch(/the match ran at least 3 questions/);
    expect(text()).toMatch(/at least half of them, at least 2/);
    expect(text()).not.toMatch(/top half/);
  });

  it("pays coins and lists the leaderboard as a Points match does", () => {
    const points = gameDescription("versus-classic");

    expect(rules().coins).toBe(points.coins);
    expect(rules().leaderboard).toMatch(/last one standing/);
  });
});

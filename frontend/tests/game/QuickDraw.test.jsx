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
  POINTS_PER_COIN,
  QUICKDRAW_BASE_POINTS,
  QUICKDRAW_COIN_DIVISOR,
  QUICKDRAW_MAX_READING_SECONDS,
  QUICKDRAW_MIN_READING_SECONDS,
  QUICKDRAW_RANK_POINTS,
  QUICKDRAW_SPEED_POINTS,
  UNFIT_MESSAGE,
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

const renderSettings = ({
  host = "alice",
  settings = SETTINGS,
  gameType = "versus-classic"
} = {}) =>
  render(
    <Provider store={store}>
      <WithDraft settings={settings}>
        {(draft) => (
          <GameSettings
            lobbyId="L1"
            host={host}
            gameType={gameType}
            gameSettings={settings}
            draft={draft}
          />
        )}
      </WithDraft>
    </Provider>
  );

const scoring = () => screen.getByRole("button", { name: /^Scoring:/ });
const choose = (name, confirm = "Choose") => {
  fireEvent.click(scoring());
  const chooser = within(screen.getByRole("dialog", { name: "Scoring" }));
  fireEvent.click(chooser.getByRole("radio", { name: new RegExp(`^${name}`) }));
  fireEvent.click(chooser.getByRole("button", { name: confirm }));
};
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Update Settings" }));
// A reply the server refuses, in words of its own choosing.
const refuse = (status, message) =>
  fetch.mockImplementation(async () => ({
    ok: false,
    status,
    json: async () => ({ message })
  }));
const openRules = () =>
  fireEvent.click(screen.getByRole("button", { name: "Scoring rules" }));
const rulesText = () => document.querySelector(".game-description").textContent;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  );
  store.dispatch(setUser({ username: "alice", verified: true }));
  store.dispatch(
    setLobby({
      lobbyId: "L1",
      categories: ["Science"],
      powerups: {},
      twentyqAvailable: false
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("the scoring setting", () => {
  it("reads Points where the lobby stores none, and saves a chosen Quick Draw", () => {
    renderSettings();
    expect(scoring()).toHaveTextContent("Points");

    choose("Quick Draw");

    expect(scoring()).toHaveTextContent("Quick Draw");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    save();
    expect(JSON.parse(fetch.mock.calls[0][1].body).gameSettings).toEqual({
      ...SETTINGS,
      ruleset: "quickdraw"
    });
  });

  it("changes nothing when the chooser is cancelled", () => {
    renderSettings();

    choose("Quick Draw", "Cancel");

    expect(scoring()).toHaveTextContent("Points");
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
  });

  it("is not unsaved after choosing Points on a lobby that stores none", () => {
    renderSettings();

    choose("Points");

    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
  });

  it("offers one rule line per way of scoring", () => {
    renderSettings();

    fireEvent.click(scoring());

    const group = screen.getByRole("radiogroup", { name: "Scoring" });
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(
      screen.getByText("The fastest correct answer wins most.")
    ).toBeInTheDocument();
  });

  it.each([
    ["offers", true, 1],
    ["leaves out", false, 0]
  ])(
    "%s Meme 20 Questions as the server says",
    (_case, twentyqAvailable, count) => {
      store.dispatch(
        setLobby({
          lobbyId: "L1",
          categories: ["Science"],
          powerups: {},
          twentyqAvailable
        })
      );
      // A lobby type the mode can be played in: the chooser lists it only there.
      renderSettings({ gameType: "versus-knowledge" });

      fireEvent.click(scoring());

      expect(
        screen.queryAllByRole("radio", { name: /^Meme 20 Questions/ })
      ).toHaveLength(count);
    }
  );

  it("says why a lobby set to Meme 20 Questions cannot keep it", () => {
    renderSettings({ settings: { ...SETTINGS, ruleset: "twentyq" } });

    fireEvent.click(scoring());

    expect(
      within(screen.getByRole("dialog", { name: "Scoring" })).getByText(
        "The AI judge is off; choose another mode."
      )
    ).toBeInTheDocument();
  });

  it("cannot be opened by a player who is not the host", () => {
    renderSettings({ host: "bob" });

    expect(scoring()).toBeDisabled();
  });

  it("shows the server's refusal of the choice under the field until another is made", async () => {
    refuse(400, "Quick Draw is not played here.");
    renderSettings();
    choose("Quick Draw");

    save();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Quick Draw is not played here."
    );
    choose("Points");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("words a refusal that came with no message", async () => {
    refuse(400, "");
    renderSettings();
    choose("Quick Draw");

    save();

    expect(await screen.findByRole("alert")).toHaveTextContent(UNFIT_MESSAGE);
  });

  it.each([
    ["a failure that is no refusal", 500, true],
    ["a refusal of another setting", 400, false]
  ])("puts nothing under the field after %s", async (_, status, changed) => {
    refuse(status, "Nothing saved.");
    renderSettings();
    if (changed) choose("Quick Draw");
    else {
      fireEvent.change(screen.getByLabelText("Lobby Name:"), {
        target: { value: "Saturday" }
      });
    }

    await act(async () => save());

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("opens its chooser on a stored scoring this build does not know", () => {
    renderSettings({ settings: { ...SETTINGS, ruleset: "mystery" } });

    fireEvent.click(scoring());

    expect(screen.getAllByRole("radio")[0]).toHaveFocus();
  });

  it("shows the host the rules of the drafted scoring", () => {
    renderSettings();
    choose("Quick Draw");

    openRules();

    expect(rulesText()).toContain("reading time");
  });

  it("shows a guest the rules of the saved scoring", () => {
    renderSettings({
      host: "bob",
      settings: { ...SETTINGS, ruleset: "quickdraw" }
    });

    openRules();

    expect(rulesText()).toContain("reading time");
  });
});

describe("the Quick Draw rules text", () => {
  const rules = (gameType) =>
    gameDescription(gameType, "quickdraw").rules.join(" ");

  it("states the points, the reading time and the refused power-up", () => {
    const text = rules("versus-classic");

    expect(text).toContain(`${QUICKDRAW_BASE_POINTS} points`);
    expect(text).toContain(`up to ${QUICKDRAW_SPEED_POINTS}`);
    expect(text).toContain(
      `${QUICKDRAW_MIN_READING_SECONDS} to ${QUICKDRAW_MAX_READING_SECONDS} seconds`
    );
    expect(text).toContain(`up to ${QUICKDRAW_RANK_POINTS}`);
    expect(text).toContain("Double Points cannot be used");
  });

  it("shares no scoring sentence with Points, either way round", () => {
    const points = gameDescription("versus-classic").rules;
    const quick = gameDescription("versus-classic", "quickdraw").rules;

    // Only what both say of any match: how to answer, when it is credited and who wins.
    expect(points.filter((rule) => quick.includes(rule))).toEqual([
      "Select the correct option before the time runs out",
      "Stats and coins are credited when the match ends",
      "The top half of players by score win; a player with no score never wins",
      "A win counts on the leaderboard's Wins only when at least one opponent answered at least half of the questions",
      "A win stops counting once you have 3 counted wins that day (UTC) against every opponent who played in it; coins and points are not affected"
    ]);
  });

  it("has no rank part for a solo player", () => {
    expect(rules("solo-classic")).not.toContain(
      `up to ${QUICKDRAW_RANK_POINTS}`
    );
  });

  it("states the coin rate and keeps the score off the leaderboard", () => {
    const { coins, leaderboard } = gameDescription(
      "versus-classic",
      "quickdraw"
    );

    expect(coins).toContain(
      `1 coin for every ${POINTS_PER_COIN * QUICKDRAW_COIN_DIVISOR} points`
    );
    expect(leaderboard).not.toMatch(/^Your score/);
  });

  it("names a scoring this build does not know by its stored value", () => {
    expect(rulesetName("mystery")).toBe("mystery");
  });

  it("leaves the Points text as it was", () => {
    expect(gameDescription("versus-classic", "points")).toEqual(
      gameDescription("versus-classic")
    );
    expect(gameDescription("versus-classic").coins).toMatch(/every 100 points/);
  });
});

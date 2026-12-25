import "@testing-library/jest-dom";
import React from "react";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen
} from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameSettings from "../../src/components/game/gamelobby/GameSettings.tsx";
import { WithDraft } from "./WithDraft";
import { playClickSound } from "../../src/utils/soundManager";
import { useSettingsDraft } from "../../src/components/game/gamelobby/useSettingsDraft";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const SETTINGS = {
  numQuestions: 5,
  timePerQuestion: 20,
  difficulty: 3,
  categories: ["Science"],
  name: "Friday",
  publicVisible: false
};

const view = ({
  gameType = "coop-classic",
  host = "alice",
  gameSettings = SETTINGS
} = {}) => (
  <Provider store={store}>
    <WithDraft settings={gameSettings}>
      {(draft) => (
        <GameSettings
          lobbyId="L1"
          host={host}
          gameType={gameType}
          gameSettings={gameSettings}
          draft={draft}
        />
      )}
    </WithDraft>
  </Provider>
);

const nameField = () => screen.getByRole("textbox");
const rename = (value) => fireEvent.change(nameField(), { target: { value } });
const save = () =>
  fireEvent.click(screen.getByRole("button", { name: "Update Settings" }));
const inputs = (container) => [...container.querySelectorAll("input")];

beforeEach(() => {
  vi.clearAllMocks();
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
});

afterEach(() => vi.unstubAllGlobals());

describe("The lobby settings draft", () => {
  it("saves and clicks only while it differs from the lobby's settings", () => {
    render(view());

    save();
    rename("Saturday");
    rename("Friday");
    save();

    expect(fetch).not.toHaveBeenCalled();
    expect(playClickSound).not.toHaveBeenCalled();

    rename("Saturday");
    save();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(playClickSound).toHaveBeenCalledTimes(1);
  });

  it("is replaced when new settings arrive from the lobby", () => {
    const { rerender } = render(view());
    rename("Half typ");

    rerender(view({ gameSettings: { ...SETTINGS, name: "Quiz night" } }));

    expect(nameField()).toHaveValue("Quiz night");
  });

  // Name, visibility and three numbers, then versus's teams switch, then one box per category or
  // the community switch.
  it.each([
    ["coop-classic", 7],
    ["versus-knowledge", 7]
  ])("cannot be edited by a guest of a %s lobby", (gameType, inputCount) => {
    const { container } = render(view({ gameType, host: "bob" }));

    expect(
      screen.getByText("Only the host can change the settings.")
    ).toBeInTheDocument();
    expect(inputs(container)).toHaveLength(inputCount);
    inputs(container).forEach((input) => expect(input).toBeDisabled());
  });

  it("can be edited by the host", () => {
    const { container } = render(view());

    expect(screen.queryByText(/only the host/i)).not.toBeInTheDocument();
    inputs(container).forEach((input) => expect(input).toBeEnabled());
  });
});

describe("The draft of another lobby", () => {
  it("does not carry over, though the saved settings read the same", () => {
    const { result, rerender } = renderHook(
      ({ lobbyId, saved }) => useSettingsDraft(saved, lobbyId),
      {
        initialProps: { lobbyId: "L1", saved: SETTINGS },
        wrapper: ({ children }) => <Provider store={store}>{children}</Provider>
      }
    );
    act(() =>
      result.current.handleChange({
        target: { name: "numQuestions", value: "7", type: "number" }
      })
    );

    rerender({ lobbyId: "L2", saved: { ...SETTINGS } });

    expect(result.current.changes).toEqual([]);
  });
});

describe("The rules popup", () => {
  it("closes on a press outside it, not on a press inside it", () => {
    const { container } = render(view());
    fireEvent.click(container.querySelector(".game-lobby-settings-header svg"));

    fireEvent.mouseDown(screen.getByText("Rules:"));

    expect(screen.getByText("Rules:")).toBeInTheDocument();

    fireEvent.mouseDown(container.querySelector(".popup-overlay"));

    expect(screen.queryByText("Rules:")).not.toBeInTheDocument();
  });
});

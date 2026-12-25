import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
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

beforeEach(() => {
  store.dispatch(
    setLobby({ lobbyId: "L1", categories: ["Science"], powerups: {} })
  );
});

const openRules = () => {
  render(
    <Provider store={store}>
      <WithDraft settings={SETTINGS}>
        {(draft) => (
          <GameSettings
            lobbyId="L1"
            host="alice"
            gameType="solo-classic"
            gameSettings={SETTINGS}
            draft={draft}
          />
        )}
      </WithDraft>
    </Provider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Scoring rules" }));
  return screen.getByRole("dialog", { name: "Scoring rules" });
};

const dialog = () => screen.queryByRole("dialog", { name: "Scoring rules" });

describe("the scoring rules in a lobby", () => {
  it("open from a button and can be scrolled by keyboard", () => {
    const rules = openRules();

    expect(rules).toHaveTextContent("Rules:");
    expect(rules.querySelector("[tabindex='0']")).toHaveTextContent("Rules:");
  });

  it("are opened from beside the heading, which keeps its own name", () => {
    openRules();

    const heading = screen.getByRole("heading", {
      name: "Lobby Settings - Classic"
    });
    // A browser adds the name of a control inside a heading to the heading's own.
    expect(heading).not.toContainElement(
      screen.getByRole("button", { name: "Scoring rules" })
    );
  });

  it.each([
    ["the close button", () => fireEvent.click(screen.getByLabelText("Close"))],
    // What the browser sends a modal dialog for the Escape key.
    ["Escape", () => fireEvent(dialog(), new Event("cancel"))]
  ])("close with %s", (_way, close) => {
    openRules();

    close();

    expect(dialog()).not.toBeInTheDocument();
  });
});

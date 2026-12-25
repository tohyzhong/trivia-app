import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setLobby } from "../../src/redux/lobbySlice.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import GameSettings from "../../src/components/game/gamelobby/GameSettings.tsx";
import { WithDraft } from "./WithDraft";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

beforeEach(() => {
  store.dispatch(setUser({ username: "alice", verified: true }));
  store.dispatch(
    setLobby({
      lobbyId: "L1",
      categories: ["Science", "Sports", "Community"],
      powerups: {}
    })
  );
  render(
    <Provider store={store}>
      <MemoryRouter>
        <WithDraft
          settings={{
            numQuestions: 5,
            timePerQuestion: 20,
            difficulty: 3,
            categories: ["Science", "Sports"],
            name: "Friday",
            publicVisible: false
          }}
        >
          {(draft) => (
            <GameSettings
              lobbyId="L1"
              host="alice"
              gameType="solo-classic"
              gameSettings={{
                numQuestions: 5,
                timePerQuestion: 20,
                difficulty: 3,
                categories: ["Science", "Sports"],
                name: "Friday",
                publicVisible: false
              }}
              draft={draft}
            />
          )}
        </WithDraft>
      </MemoryRouter>
    </Provider>
  );
});

const box = (name) => screen.getByRole("checkbox", { name });

describe("categories while Community is ticked", () => {
  it("show unchecked, as the server will store only Community", () => {
    expect(box("Science")).toBeChecked();
    expect(box("Sports")).toBeChecked();

    fireEvent.click(box("Community"));

    expect(box("Community")).toBeChecked();
    expect(box("Science")).not.toBeChecked();
    expect(box("Sports")).not.toBeChecked();
    expect(box("Science")).toBeDisabled();
  });

  it("show the earlier choice again once Community is unticked", () => {
    fireEvent.click(box("Community"));
    fireEvent.click(box("Community"));

    expect(box("Science")).toBeChecked();
    expect(box("Sports")).toBeChecked();
    expect(box("Science")).toBeEnabled();
  });
});

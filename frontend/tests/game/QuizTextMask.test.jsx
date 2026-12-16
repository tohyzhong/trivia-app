import "@testing-library/jest-dom";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import Classic from "../../src/components/game/quiz/Classic.tsx";
import store from "../../src/redux/store.tsx";
import { updateSoundSettings } from "../../src/redux/soundSettingsSlice";

vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

const showProfanities = (profanityEnabled) =>
  store.dispatch(
    updateSoundSettings({
      overallSound: 100,
      bgmVolume: 100,
      sfxVolume: 100,
      profanityEnabled
    })
  );

const question = {
  question: "Who said what the fuck?",
  options: ["Alice", "Bob", "f u c k", "Dan"],
  category: "General",
  difficulty: 1
};

const renderClassic = () =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Classic
          lobbyId="lobby-1"
          currentQuestion={1}
          totalQuestions={3}
          classicQuestion={question}
          optionSelected={0}
          onOwnSelection={() => {}}
          inputsDisabled={false}
          answerRevealed={false}
          playerStates={{}}
          teamStates={undefined}
          profilePictures={{}}
          renderActions={() => null}
        />
      </MemoryRouter>
    </Provider>
  );

afterEach(() => showProfanities(false));

describe("question text filter", () => {
  it("masks the question and its options with the toggle off", () => {
    renderClassic();

    expect(screen.getByText("Who said what the f***?")).toBeVisible();
    expect(screen.getByRole("button", { name: "f * * *" })).toBeVisible();
  });

  it("shows the question as written with the toggle on", () => {
    showProfanities(true);

    renderClassic();

    expect(screen.getByText("Who said what the fuck?")).toBeVisible();
    expect(screen.getByRole("button", { name: "f u c k" })).toBeVisible();
  });
});

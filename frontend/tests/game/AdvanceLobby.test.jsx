import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Classic from "../../src/components/game/quiz/Classic.tsx";
import Knowledge from "../../src/components/game/quiz/Knowledge.tsx";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";

vi.mock("../../src/context/SocketContext", () => ({
  useSocket: () => ({ on: () => {}, off: () => {} })
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

const common = {
  lobbyId: "lobby-1",
  currentQuestion: 2,
  totalQuestions: 3,
  onOwnSelection: () => {},
  submitted: true,
  answerRevealed: true,
  playerStates: { tester: { score: 0, answerHistory: {} } },
  teamStates: undefined,
  profilePictures: {},
  serverTimeNow: new Date(),
  readyCountdown: {}
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => [] })
  );
  store.dispatch(
    setUser({ username: "tester", verified: true, banned: false })
  );
});

const renderWithStore = (ui) =>
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>
  );

const advance = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Next Question/ }));
  });
};

const expectAdvanceOfRound = (round) => {
  const [url, init] = fetch.mock.calls.at(-1);
  expect(url).toContain("/api/lobby/advancelobby/lobby-1");
  expect(JSON.parse(init.body)).toEqual({ round });
};

describe("Advancing the lobby", () => {
  it("names the round it advances from in Classic", async () => {
    renderWithStore(
      <Classic
        {...common}
        optionSelected={0}
        classicQuestion={{
          question: "Which one?",
          options: ["A", "B", "C", "D"],
          correctOption: 3,
          explanation: ".",
          category: "General",
          difficulty: 1
        }}
      />
    );

    await advance();

    expectAdvanceOfRound(2);
  });

  it("names the round it advances from in Knowledge", async () => {
    renderWithStore(
      <Knowledge
        {...common}
        optionSelected=""
        knowledgeQuestion={{
          question: "meme.jpg",
          correctOption: "Doge",
          difficulty: 1
        }}
      />
    );

    await advance();

    expectAdvanceOfRound(2);
  });
});

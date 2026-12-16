import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Classic from "../../src/components/game/quiz/Classic.tsx";
import Knowledge from "../../src/components/game/quiz/Knowledge.tsx";
import QuizDisplay from "../../src/components/game/quiz/QuizDisplay.tsx";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";

// The quiz screens listen on the shared socket; the test plays the server's part.
const listeners = new Map();
const fakeSocket = {
  on: (event, handler) => listeners.set(event, handler),
  off: (event) => listeners.delete(event)
};

vi.mock("../../src/context/useSocket", () => ({
  useSocket: () => fakeSocket
}));
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

const classicQuestion = {
  question: "Which one?",
  options: ["A", "B", "C", "D"],
  category: "General",
  difficulty: 1
};
const knowledgeQuestion = { question: "meme.jpg", difficulty: 1 };

beforeEach(() => {
  listeners.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => [] })
  );
  store.dispatch(
    setUser({ username: "tester", verified: true, banned: false })
  );
});

const classicProps = (overrides = {}) => ({
  lobbyId: "lobby-1",
  currentQuestion: 2,
  totalQuestions: 3,
  classicQuestion,
  optionSelected: 0,
  onOwnSelection: () => {},
  inputsDisabled: false,
  answerRevealed: false,
  playerStates: { tester: { score: 0, answerHistory: {} } },
  teamStates: undefined,
  profilePictures: {},
  renderActions: () => null,
  ...overrides
});

const knowledgeProps = (overrides = {}) => ({
  lobbyId: "lobby-1",
  currentQuestion: 2,
  totalQuestions: 3,
  knowledgeQuestion,
  optionSelected: "",
  onOwnSelection: () => {},
  inputsDisabled: false,
  answerRevealed: false,
  playerStates: { tester: { score: 0, answerHistory: {} } },
  teamStates: undefined,
  profilePictures: {},
  renderActions: () => null,
  ...overrides
});

const renderWithStore = (ui) =>
  render(
    <Provider store={store}>
      <MemoryRouter>{ui}</MemoryRouter>
    </Provider>
  );

const sentBody = () => JSON.parse(fetch.mock.calls.at(-1)[1].body);

describe("Classic answers", () => {
  it("sends the round and the chosen option, and no player name", () => {
    renderWithStore(<Classic {...classicProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "C" }));

    expect(fetch.mock.calls.at(-1)[0]).toContain("/api/lobby/submit/lobby-1");
    expect(sentBody()).toEqual({ round: 2, option: 3 });
  });

  it("marks the player's own pick while the round is open", () => {
    renderWithStore(<Classic {...classicProps({ optionSelected: 2 })} />);

    expect(screen.getByRole("button", { name: "B" })).toHaveClass("selected");
    expect(screen.getByRole("button", { name: "A" })).not.toHaveClass(
      "selected"
    );
  });

  it("marks a wrong pick wrong and the answer key correct once revealed", () => {
    const revealed = {
      ...classicQuestion,
      correctOption: 3,
      explanation: "Because."
    };

    renderWithStore(
      <Classic
        {...classicProps({
          classicQuestion: revealed,
          optionSelected: 2,
          answerRevealed: true,
          inputsDisabled: true
        })}
      />
    );

    expect(screen.getByRole("button", { name: "B" })).toHaveClass("wrong");
    expect(screen.getByRole("button", { name: "C" })).toHaveClass("correct");
  });
});

describe("Knowledge answers", () => {
  it("sends the round and the typed answer, and no player name", async () => {
    renderWithStore(<Knowledge {...knowledgeProps()} />);

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText("Meme Name"), {
        target: { value: "Doge" }
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Confirm"));
    });

    expect(sentBody()).toEqual({ round: 2, option: "Doge" });
  });

  it("shows the answer the server confirmed for the player", () => {
    renderWithStore(
      <Knowledge {...knowledgeProps({ optionSelected: "Doge" })} />
    );

    expect(screen.getByText("Submitted: Doge")).toBeInTheDocument();
    expect(screen.getByText("Confirm")).toHaveClass("disabled");
  });

  it("lists each player's answer once the round is revealed", () => {
    renderWithStore(
      <Knowledge
        {...knowledgeProps({
          knowledgeQuestion: { ...knowledgeQuestion, correctOption: "Doge" },
          optionSelected: "Doge",
          answerRevealed: true,
          inputsDisabled: true,
          playerStates: {
            tester: { score: 100, answerHistory: {}, selectedOption: "Doge" },
            rival: { score: 0, answerHistory: {}, selectedOption: "" }
          }
        })}
      />
    );

    expect(screen.getAllByText("Doge").length).toBeGreaterThan(0);
    expect(screen.getByText("(no answer)")).toBeInTheDocument();
  });
});

const gameState = (overrides = {}) => ({
  currentQuestion: 1,
  question: classicQuestion,
  playerStates: { tester: { score: 0, answerHistory: {}, submitted: false } },
  answerRevealed: false,
  lastUpdate: new Date(),
  ...overrides
});

const renderQuiz = (state, gameType = "solo-classic") =>
  renderWithStore(
    <QuizDisplay
      lobbyId="lobby-1"
      lobbyChat={[]}
      profilePictures={{}}
      gameType={gameType}
      gameState={state}
      serverNow={new Date()}
      timeLimit={30}
      totalQuestions={3}
      handleLeave={() => {}}
      host="tester"
    />
  );

const ownSelection = (round, option, seq) => ({
  round,
  option,
  at: null,
  locked: false,
  seq
});

describe("QuizDisplay own pick", () => {
  it("starts from the pick the server sent with the game state", () => {
    renderQuiz(gameState({ ownSelection: ownSelection(1, 2) }));

    expect(screen.getByRole("button", { name: "B" })).toHaveClass("selected");
  });

  it("follows the own-selection message the server sends after an answer", () => {
    renderQuiz(gameState());
    expect(screen.getByRole("button", { name: "C" })).not.toHaveClass(
      "selected"
    );

    act(() => listeners.get("ownSelection")(ownSelection(1, 3)));

    expect(screen.getByRole("button", { name: "C" })).toHaveClass("selected");
  });

  it("does not show a pick that belongs to an earlier round", () => {
    renderQuiz(
      gameState({ currentQuestion: 2, ownSelection: ownSelection(1, 2) })
    );

    expect(screen.getByRole("button", { name: "B" })).not.toHaveClass(
      "selected"
    );
  });

  it("shows a typed answer from the own-selection message in a knowledge game", () => {
    renderQuiz(gameState({ question: knowledgeQuestion }), "solo-knowledge");

    act(() => listeners.get("ownSelection")(ownSelection(1, "Doge")));

    expect(screen.getByText("Submitted: Doge")).toBeInTheDocument();
  });
});

describe("QuizDisplay after an answer is sent", () => {
  // The submit response confirms the pick; the socket message never arrives.
  const confirmPick = (round, option) =>
    fetch.mockImplementation(async (url) => ({
      ok: true,
      json: async () =>
        url.includes("/submit/")
          ? { ownSelection: ownSelection(round, option) }
          : []
    }));

  it("shows the classic pick the submit response confirms", async () => {
    confirmPick(1, 3);
    renderQuiz(gameState());

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "C" }));
    });

    expect(screen.getByRole("button", { name: "C" })).toHaveClass("selected");
  });

  it("shows the knowledge answer the submit response confirms", async () => {
    confirmPick(1, "Doge");
    renderQuiz(gameState({ question: knowledgeQuestion }), "solo-knowledge");

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText("Meme Name"), {
        target: { value: "Doge" }
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Confirm"));
    });

    expect(screen.getByText("Submitted: Doge")).toBeInTheDocument();
  });

  it("keeps the earlier pick when the submit is refused", async () => {
    fetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: "no" })
    });
    renderQuiz(gameState({ ownSelection: ownSelection(1, 2) }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "C" }));
    });

    expect(screen.getByRole("button", { name: "B" })).toHaveClass("selected");
  });
});

describe("QuizDisplay with picks confirmed out of order", () => {
  const gameState = (overrides = {}) => ({
    currentQuestion: 1,
    question: classicQuestion,
    playerStates: { tester: { score: 0, answerHistory: {}, submitted: false } },
    answerRevealed: false,
    lastUpdate: new Date(),
    ...overrides
  });
  const renderQuiz = (state) =>
    renderWithStore(
      <QuizDisplay
        lobbyId="lobby-1"
        lobbyChat={[]}
        profilePictures={{}}
        gameType="solo-classic"
        gameState={state}
        serverNow={new Date()}
        timeLimit={30}
        totalQuestions={3}
        handleLeave={() => {}}
        host="tester"
      />
    );
  // The submit response for the click on C confirms `confirmed`.
  const clickCConfirming = async (confirmed) => {
    fetch.mockImplementation(async (url) => ({
      ok: true,
      json: async () =>
        url.includes("/submit/") ? { ownSelection: confirmed } : []
    }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "C" }));
    });
  };

  it("keeps the pick stored last when an earlier one is confirmed after it", async () => {
    renderQuiz(gameState());
    act(() => listeners.get("ownSelection")(ownSelection(1, 2, 2)));

    await clickCConfirming(ownSelection(1, 3, 1));

    expect(screen.getByRole("button", { name: "B" })).toHaveClass("selected");
    expect(screen.getByRole("button", { name: "C" })).not.toHaveClass(
      "selected"
    );
  });

  it("takes the confirmation stored later over an earlier pick", async () => {
    renderQuiz(gameState());
    act(() => listeners.get("ownSelection")(ownSelection(1, 2, 1)));

    await clickCConfirming(ownSelection(1, 3, 2));

    expect(screen.getByRole("button", { name: "C" })).toHaveClass("selected");
  });

  it("takes the pick of the open round over an earlier round's", async () => {
    renderQuiz(
      gameState({ currentQuestion: 2, ownSelection: ownSelection(1, 2, 9) })
    );

    await clickCConfirming(ownSelection(2, 3, 3));

    expect(screen.getByRole("button", { name: "C" })).toHaveClass("selected");
  });
});

describe("QuizDisplay when a classic answer does not go through", () => {
  it("tells the player why", async () => {
    store.dispatch({ type: "error/clearError" });
    fetch.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: "You are not in this lobby." })
    });
    renderQuiz(gameState());

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "C" }));
    });

    expect(store.getState().error).toMatchObject({
      errorMessage: "You are not in this lobby.",
      success: false
    });
  });

  it("tells the player when the server cannot be reached", async () => {
    store.dispatch({ type: "error/clearError" });
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    renderQuiz(gameState());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "C" }));
    });

    expect(store.getState().error.errorMessage).toBe(
      "Could not reach the server. Check your connection and try again."
    );
  });
});

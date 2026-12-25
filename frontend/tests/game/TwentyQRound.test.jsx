import "@testing-library/jest-dom";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  gameDescription,
  rulesetName
} from "../../src/components/game/gamelobby/gameRules.ts";
import {
  closedRound,
  harness,
  installQuizHarness,
  openRound,
  passTime,
  player,
  renderQuiz
} from "./quizRoundHarness.jsx";

vi.mock("../../src/context/useSocket", async () => {
  const { fakeSocket } = await import("./quizClock.js");
  return { useSocket: () => fakeSocket };
});
vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));
vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

installQuizHarness();

const question = { _id: "r1", question: "?" };
const players = {
  tester: player(),
  second: player({ score: 160 }),
  third: player()
};
const twentyq = {
  asked: [
    { by: "second", text: "Is it an animal?", answer: "yes" },
    { by: "third", text: "Is it from a film?", answer: "no" },
    { by: "tester", text: "Is it old?", answer: "can't tell" },
    { by: "third", text: null, answer: "guess" },
    { by: "third", text: "Is it new?", answer: null }
  ],
  left: 15,
  share: 6,
  askCounts: { second: 2, third: 2, tester: 1 },
  guessCounts: { tester: 1, second: 1, third: 3 },
  solved: { second: { left: 12 } }
};

const open = (state = {}) =>
  renderQuiz(
    openRound({
      question,
      playerStates: players,
      twentyq: { ...twentyq, ...state }
    }),
    "versus-knowledge",
    undefined,
    {},
    "twentyq"
  );

const type = async (label, value, button) => {
  fireEvent.change(screen.getByRole("textbox", { name: label }), {
    target: { value }
  });
  fireEvent.click(screen.getByRole("button", { name: button }));
  await passTime(0);
};
const sentTo = (path) =>
  harness.requests.filter((request) => request.url.includes(path));

describe("an open 20 questions round", () => {
  it("shows the round, the questions left and the shared log", async () => {
    await open();

    expect(screen.getByText("Round 1 / 3")).toBeInTheDocument();
    expect(screen.getByText("15 / 20")).toBeInTheDocument();
    const rows = within(
      screen.getByRole("list", { name: "Questions asked" })
    ).getAllByRole("listitem");
    for (const [i, texts] of [
      ["Is it an animal?", "second", "Yes"],
      ["Is it from a film?", "third", "No"],
      ["Is it old?", "tester", "Can't tell"],
      // A question a wrong guess spent is shown, without the guess itself.
      ["a wrong guess", "third", "Used"],
      ["Is it new?", "third", "Asking"]
    ].entries())
      for (const text of texts)
        expect(within(rows[i]).getByText(text)).toBeInTheDocument();
    expect(screen.getByText("Guesses left: 2 of 3")).toBeInTheDocument();
    // Guesses are made with their own button: there is no answer to lock in.
    expect(
      screen.queryByRole("button", { name: /Lock in/ })
    ).not.toBeInTheDocument();
  });

  it("shows each player's guesses used, or who solved it, never a guess", async () => {
    await open();

    for (const note of ["1 / 3", "✓ 12 left", "3 / 3"])
      expect(screen.getByText(note)).toBeInTheDocument();
  });

  it.each([
    ["Ask a yes or no question", "Ask", "/api/knowledgelobby/ask/lobby-1"],
    ["Guess the meme", "Guess", "/api/knowledgelobby/guess/lobby-1"]
  ])("sends %s once, and empties the box", async (label, button, path) => {
    await open();

    await type(label, "  Is it a cat?  ", button);

    expect(sentTo(path)).toEqual([
      expect.objectContaining({ body: { round: 1, text: "Is it a cat?" } })
    ]);
    expect(screen.getByRole("textbox", { name: label })).toHaveValue("");
  });

  it.each([
    ["all 20 are used", { left: 0 }, "Ask", "Guess"],
    [
      "the player has no guess left",
      { guessCounts: { tester: 3 } },
      "Guess",
      "Ask"
    ]
  ])("closes one box when %s", async (_case, state, closed, stillOpen) => {
    await open(state);
    const boxes = { Ask: "Ask a yes or no question", Guess: "Guess the meme" };
    const box = (button) =>
      screen.getByRole("textbox", { name: boxes[button] });

    expect(box(closed)).toBeDisabled();
    expect(box(stillOpen)).toBeEnabled();
  });

  it("closes the ask box, and says so, once the player has used their share", async () => {
    await open({ askCounts: { tester: 6 } });

    expect(
      screen.getByRole("textbox", { name: "You have used your questions" })
    ).toBeDisabled();
    expect(
      screen.getByRole("textbox", { name: "Guess the meme" })
    ).toBeEnabled();
  });

  it("shows the character count from the first keystroke, announced politely", async () => {
    await open();

    const ask = screen.getByRole("textbox", {
      name: "Ask a yes or no question"
    });
    expect(screen.getAllByText("0 / 100")).toHaveLength(2);
    expect(ask).toHaveAccessibleDescription("0 / 100");

    fireEvent.change(ask, { target: { value: "Is it" } });

    expect(ask).toHaveAccessibleDescription("5 / 100");
    expect(screen.getByText("5 / 100", { exact: true })).toHaveAttribute(
      "aria-live",
      "polite"
    );
  });

  it("closes both boxes once the player has solved it", async () => {
    await open({ solved: { tester: { left: 9 } } });

    expect(
      screen.getByText("You solved it with 9 questions left.")
    ).toBeInTheDocument();
    for (const name of ["Ask a yes or no question", "Guess the meme"])
      expect(screen.getByRole("textbox", { name })).toBeDisabled();
  });
});

describe("a closed 20 questions round", () => {
  const closed = () =>
    renderQuiz(
      closedRound({
        question: { ...question, correctOption: "Keyboard Cat" },
        playerStates: {
          tester: player({ correctScore: 0 }),
          second: player({ score: 160, correctScore: 160 }),
          third: player({ correctScore: 0 })
        },
        twentyq: {
          ...twentyq,
          guesses: {
            second: ["Nyan Cat", "keyboard cat"],
            third: ["Maru", "Doge"]
          }
        }
      }),
      "versus-knowledge",
      undefined,
      {},
      "twentyq"
    );

  it("names the meme and shows every player's guesses and points", async () => {
    await closed();

    expect(screen.getByText("Keyboard Cat")).toBeInTheDocument();
    expect(
      screen.getByText("5 of 20 questions were used.")
    ).toBeInTheDocument();
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    const points = [
      ["second", "+160"],
      ["tester", "0"],
      ["third", "0"]
    ];
    for (const [i, [name, scored]] of points.entries()) {
      const row = within(rows[i + 1]);
      expect(row.getByRole("rowheader")).toHaveTextContent(name);
      expect(row.getAllByRole("cell").at(-1)).toHaveTextContent(scored);
    }
    expect(within(rows[2]).getByText("No guess")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Next Round/ })
    ).toBeInTheDocument();
  });
});

describe("the mode's words", () => {
  it("names it and says how it is played", () => {
    expect(rulesetName("twentyq")).toBe("Meme 20 Questions");

    const rules = gameDescription("versus-knowledge", "twentyq");

    expect(rules.rules.join(" ")).toContain("20 yes or no questions");
    expect(rules.rules.join(" ")).toContain("3 guesses");
    expect(rules.rules.join(" ")).toContain(
      "20 divided by the players, never fewer than 3"
    );
    expect(rules.rules.join(" ")).toContain(
      "A wrong guess uses up one of the lobby's questions"
    );
    expect(rules.rules.join(" ")).not.toContain("dropdown");
    expect(rules.leaderboard).toBe("Nothing: this mode adds to no leaderboard");
  });
});

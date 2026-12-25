import "@testing-library/jest-dom";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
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

const ASK = "Ask a yes or no question";
const GUESS = "Guess the meme";

const line = (text, answer, by = "second") => ({ by, text, answer });
const first = line("Is it an animal?", "yes");

const round = ({ twentyq, ...state } = {}) =>
  openRound({
    question: { _id: "r1", question: "?" },
    playerStates: { tester: player(), second: player() },
    twentyq: {
      asked: [first],
      left: 19,
      share: 10,
      askCounts: { second: 1 },
      guessCounts: {},
      solved: {},
      ...twentyq
    },
    ...state
  });
const revealed = () =>
  closedRound({
    question: { _id: "r1", question: "?", correctOption: "Keyboard Cat" },
    playerStates: {
      tester: player({ correctScore: 140 }),
      second: player({ correctScore: 0 })
    },
    twentyq: {
      asked: [first],
      left: 19,
      share: 10,
      askCounts: { second: 1 },
      guessCounts: { tester: 2 },
      solved: { tester: { left: 8 } },
      guesses: { tester: ["Nyan Cat", "Keyboard Cat"] }
    }
  });

const show = (state) =>
  renderQuiz(state, "versus-knowledge", undefined, {}, "twentyq");

const box = (name) => screen.getByRole("textbox", { name });
const button = (name) => screen.getByRole("button", { name });
const write = (name, value) =>
  fireEvent.change(box(name), { target: { value } });
const press = async (name) => {
  fireEvent.click(button(name));
  await passTime(0);
};
const reply = (body, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body
});
const answerWith = (...replies) => {
  for (const next of replies) fetch.mockImplementationOnce(async () => next);
};
const log = () => screen.getByRole("list", { name: "Questions asked" });

// jsdom lays nothing out: the sizes are given, and only the position moves.
const fakeLayout = (list, { scrollHeight, clientHeight, scrollTop }) => {
  let top = scrollTop;
  Object.defineProperties(list, {
    scrollHeight: { get: () => scrollHeight, configurable: true },
    clientHeight: { get: () => clientHeight, configurable: true },
    scrollTop: {
      get: () => top,
      set: (value) => (top = value),
      configurable: true
    }
  });
};

describe("the log", () => {
  const more = round({
    twentyq: { asked: [first, line("Is it old?", "no")], left: 18 }
  });

  it("follows a new line for a reader at the bottom", async () => {
    const update = await show(round());
    fakeLayout(log(), {
      scrollHeight: 1000,
      clientHeight: 200,
      scrollTop: 800
    });
    fireEvent.scroll(log());

    await update(more);

    expect(log().scrollTop).toBe(1000);
    expect(
      screen.queryByRole("button", { name: "New lines below" })
    ).not.toBeInTheDocument();
  });

  it("stays put for one who scrolled up, and offers the way down", async () => {
    const update = await show(round());
    fakeLayout(log(), { scrollHeight: 1000, clientHeight: 200, scrollTop: 0 });
    fireEvent.scroll(log());

    await update(more);

    expect(log().scrollTop).toBe(0);
    await press("New lines below");
    expect(log().scrollTop).toBe(1000);
    expect(
      screen.queryByRole("button", { name: "New lines below" })
    ).not.toBeInTheDocument();
  });

  it("says a question is being asked until its answer is in", async () => {
    await show(round({ twentyq: { asked: [line("Is it new?", null)] } }));

    expect(within(log()).getByRole("listitem")).toHaveTextContent("Asking");
  });
});

describe("the latest answer", () => {
  const latest = () => screen.getByTestId("twentyq-latest");

  it("is announced as each one arrives, and not for those already there", async () => {
    const update = await show(round());
    expect(latest()).toHaveAttribute("role", "status");
    expect(latest()).toHaveTextContent(/^$/);

    await update(
      round({ twentyq: { asked: [first, line("Is it old?", null)] } })
    );
    expect(latest()).toHaveTextContent(/^$/);
    await update(
      round({ twentyq: { asked: [first, line("Is it old?", "no")] } })
    );

    expect(latest()).toHaveTextContent("“Is it old?”: No");
  });

  it("shows the earlier answer to a question already asked", async () => {
    await show(round());
    answerWith(reply({ answer: "yes" }));
    write(ASK, "is it an animal");

    await press("Ask");

    expect(latest()).toHaveTextContent("“is it an animal”: Yes");
  });
});

describe("sending", () => {
  it.each([ASK, GUESS])("by Enter in %j sends it", async (name) => {
    await show(round());
    write(name, "a cat");

    fireEvent.submit(box(name).closest("form"));
    await passTime(0);

    expect(harness.requests.map((r) => r.body)).toEqual([
      { round: 1, text: "a cat" }
    ]);
  });

  it("keeps the text a failed question was made of", async () => {
    await show(round());
    answerWith(reply({ message: "The judge is unavailable." }, false, 503));
    write(ASK, "Is it a cat?");

    await press("Ask");

    expect(box(ASK)).toHaveValue("Is it a cat?");
    expect(store.getState().error.errorMessage).toBe(
      "The judge is unavailable."
    );
  });

  it("keeps what is typed while the send is on its way", async () => {
    await show(round());
    let answer;
    fetch.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve))
    );
    write(ASK, "Is it a cat?");
    await press("Ask");
    expect(button("Ask")).toHaveAttribute("aria-disabled", "true");
    expect(button("Ask")).toBeEnabled();

    write(ASK, "Is it a dog?");
    await act(async () => answer(reply({ answer: "no" })));

    expect(box(ASK)).toHaveValue("Is it a dog?");
  });

  it.each([
    [true, "You got it!"],
    [false, "That is not the meme."]
  ])("says whether a guess was right (%s)", async (correct, message) => {
    await show(round());
    answerWith(reply({ correct }));
    write(GUESS, "Keyboard Cat");

    await press("Guess");

    expect(store.getState().error).toMatchObject({
      errorMessage: message,
      success: correct
    });
  });

  it("counts from the first keystroke and stops at 100", async () => {
    await show(round());
    write(ASK, "a".repeat(79));
    expect(box(ASK)).toHaveAccessibleDescription("79 / 100");

    write(ASK, "a".repeat(80));

    expect(box(ASK)).toHaveAccessibleDescription("80 / 100");
    expect(box(ASK)).toHaveAttribute("maxLength", "100");
  });
});

describe("the player's own guesses", () => {
  const mine = () => screen.getByRole("list", { name: "Your guesses" });
  const guessed = (guesses) => ({
    round: 1,
    option: null,
    at: null,
    locked: false,
    seq: 5,
    guesses
  });

  it("are listed, after a reload too", async () => {
    await show(round({ ownSelection: guessed(["Nyan Cat", "Doge"]) }));

    expect(
      within(mine())
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual(["Nyan Cat", "Doge"]);
  });

  it("join the list from the reply, and one is not sent twice", async () => {
    await show(round());
    answerWith(reply({ correct: false, ownSelection: guessed(["Nyan Cat"]) }));
    write(GUESS, "Nyan Cat");
    await press("Guess");
    expect(within(mine()).getByRole("listitem")).toHaveTextContent("Nyan Cat");

    write(GUESS, "  nyan   CAT ");
    await press("Guess");

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.getState().error.errorMessage).toBe("You already tried that.");
  });
});

describe("focus", () => {
  it("returns to the box after a send by the button", async () => {
    await show(round());
    write(ASK, "Is it a cat?");
    button("Ask").focus();

    await press("Ask");

    expect(box(ASK)).toHaveFocus();
  });

  it("goes to the note once the meme is solved", async () => {
    const update = await show(round());
    box(GUESS).focus();

    await update(round({ twentyq: { solved: { tester: { left: 19 } } } }));

    expect(
      screen.getByText("You solved it with 19 questions left.")
    ).toHaveFocus();
  });

  it("goes to the meme's name at the reveal", async () => {
    const update = await show(round());
    box(ASK).focus();

    await update(revealed());

    expect(
      screen.getByText("Keyboard Cat", { selector: "strong" })
    ).toBeInTheDocument();
    expect(document.activeElement).toHaveTextContent(
      "The meme wasKeyboard Cat"
    );
  });

  it("is left where it is for one typing elsewhere", async () => {
    const update = await show(round());
    const chat = screen.getByPlaceholderText(/^Type your message/);
    chat.focus();

    await update(revealed());

    expect(chat).toHaveFocus();
  });
});

describe("the reveal", () => {
  it("says which guess was right, in words too, and what was left", async () => {
    await show(revealed());

    const row = within(screen.getByRole("table")).getAllByRole("row")[1];
    const guesses = within(row).getAllByRole("listitem");
    expect(guesses.map((item) => item.textContent)).toEqual([
      "✗wrong: Nyan Cat",
      "✓right: Keyboard Cat, 8 left"
    ]);
  });
});

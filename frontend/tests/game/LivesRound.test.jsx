import "@testing-library/jest-dom";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  closedRound,
  installQuizHarness,
  openRound,
  optionButtons,
  player,
  renderQuiz
} from "./quizRoundHarness";
import { stubPhone } from "../utils/phone";

vi.mock("../../src/utils/soundManager", async () => ({
  ...(await vi.importActual("../../src/utils/soundManager")),
  playClickSound: vi.fn()
}));

vi.mock("../../src/hooks/useInitSound", () => ({ useInitSound: vi.fn() }));

installQuizHarness();

const playing = (overrides) => player({ lives: 2, ...overrides });
const gone = player({ lives: 0, out: true });

// `tester` is the viewer; renderQuiz plays three regular questions.
const show = (state) =>
  renderQuiz(state, "versus-classic", () => {}, { maxLives: 3 });

const lockIn = () => screen.getByRole("button", { name: /^Lock in/ });
const hearts = (name) => screen.getByRole("img", { name });
const powerup = (name) => screen.getByRole("button", { name: RegExp(name) });

describe("the hearts beside each player", () => {
  it("fills one for each life left and says the count", async () => {
    await show(openRound({ playerStates: { tester: playing(), bob: gone } }));

    expect(hearts("2 of 3 lives")).toHaveTextContent("♥♥♡");
    expect(hearts("0 of 3 lives")).toHaveTextContent("♡♡♡");
    expect(screen.getByText("out")).toBeInTheDocument();
  });

  it("empties them for a player who went out with lives left", async () => {
    await show(
      openRound({
        playerStates: { tester: playing(), bob: playing({ out: true }) }
      })
    );

    expect(hearts("0 of 3 lives")).toBeInTheDocument();
  });
});

describe("the score summary of a match with lives", () => {
  it("lists those still in first, then by score, those out last", async () => {
    await show(
      openRound({
        playerStates: {
          bob: player({ lives: 0, out: true, score: 500 }),
          amy: player({ lives: 2, score: 100 }),
          tester: player({ lives: 1, score: 300 })
        }
      })
    );

    expect(
      screen
        .getAllByRole("img", { name: /^\d of 3 lives$/ })
        .map((image) => image.getAttribute("aria-label"))
    ).toEqual(["1 of 3 lives", "2 of 3 lives", "0 of 3 lives"]);
  });
});

describe("a player who is out", () => {
  it("is told so and can neither answer nor lock in", async () => {
    await show(
      openRound({
        playerStates: { tester: gone, amy: playing(), bob: playing() }
      })
    );

    expect(
      screen.getByText("You are out. You can watch and chat.")
    ).toBeInTheDocument();
    optionButtons().forEach((button) => expect(button).toBeDisabled());
    expect(lockIn()).toBeDisabled();
  });

  it.each(["Hint Boost", "Add Time", "Double Points"])(
    "is not offered %s, and a screen reader is told why",
    async (name) => {
      await show(
        openRound({
          playerStates: { tester: gone, amy: playing(), bob: playing() }
        })
      );

      expect(powerup(name)).toBeDisabled();
      expect(powerup(name)).toHaveAccessibleName(/You are out of this match/);
    }
  );

  it("is not counted among those the round waits for", async () => {
    await show(
      openRound({
        lockedCount: 1,
        playerStates: { tester: playing(), amy: playing(), bob: gone }
      })
    );

    expect(lockIn()).toHaveTextContent("(1/2 locked)");
  });

  it("says nothing of the kind to a player still in", async () => {
    await show(openRound({ playerStates: { tester: playing(), bob: gone } }));

    expect(screen.queryByText(/You are out/)).not.toBeInTheDocument();
    optionButtons().forEach((button) => expect(button).toBeEnabled());
    ["Hint Boost", "Add Time", "Double Points"].forEach((name) =>
      expect(powerup(name)).toBeEnabled()
    );
  });
});

describe("sudden death", () => {
  const sudden = (overrides) =>
    openRound({
      currentQuestion: 5,
      playerStates: { tester: playing(), bob: playing() },
      ...overrides
    });

  it("numbers its own questions and warns those still in", async () => {
    await show(sudden());

    expect(screen.getByText("Sudden death 2 / 5")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Sudden death 2 / 5: if somebody is right and you are not, you are out."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Question /)).not.toBeInTheDocument();
  });

  it("warns nobody who is already out", async () => {
    await show(sudden({ playerStates: { tester: gone, bob: playing() } }));

    expect(screen.queryByText(/you are out\.$/)).not.toBeInTheDocument();
    expect(screen.getByText("Sudden death 2 / 5")).toBeInTheDocument();
  });

  it("does not offer Double Points, which counts for nothing, but the others", async () => {
    await show(sudden());

    expect(powerup("Double Points")).toBeDisabled();
    expect(powerup("Double Points")).toHaveAccessibleName(
      /not available in sudden death/
    );
    expect(powerup("Add Time")).toBeEnabled();
    expect(powerup("Hint Boost")).toBeEnabled();
  });
});

describe("the button after a closed round", () => {
  const ready = () => screen.getByRole("button", { name: /^Ready/ });
  const closed = (currentQuestion, playerStates) =>
    closedRound({ currentQuestion, playerStates });
  const both = { tester: playing(), bob: playing() };

  it.each([
    ["leads on while two are in and questions remain", 1, both, "Next"],
    ["leads on to sudden death after the last question", 3, both, "Next"],
    ["leads back after the fifth sudden-death question", 8, both, "Results"],
    [
      "leads back as soon as one is left",
      1,
      { tester: playing(), bob: gone },
      "Results"
    ]
  ])("%s", async (_, round, playerStates, word) => {
    await show(closed(round, playerStates));

    expect(ready()).toHaveTextContent(word);
  });
});

describe("the status line a phone has, with the scores in a sheet", () => {
  it.each([
    ["their own lives", 1, { tester: playing(), bob: playing() }, "Lives 2"],
    ["who is left, once out", 1, { tester: gone, a: playing() }, "Still in: 1"],
    [
      "who is left, in sudden death",
      5,
      { tester: playing(), bob: playing(), cat: gone },
      "Still in: 2"
    ]
  ])("shows %s", async (_, currentQuestion, playerStates, line) => {
    stubPhone();

    await show(openRound({ currentQuestion, playerStates }));

    expect(screen.getByText(line)).toBeInTheDocument();
  });

  it("is not on a wide screen, where the hearts are in view", async () => {
    await show(openRound({ playerStates: { tester: playing() } }));

    expect(screen.queryByText(/^(Lives|Still in)/)).not.toBeInTheDocument();
  });
});

describe("the reveal of a sudden-death question", () => {
  const answered = (selectedOption, mark, overrides) =>
    playing({
      selectedOption,
      answerTimeMs: 1000 * selectedOption,
      submitted: true,
      suddenHistory: { 5: mark },
      ...overrides
    });

  it("judges by its own marks and leaves out those gone before it", async () => {
    await show(
      closedRound({
        currentQuestion: 5,
        playerStates: {
          tester: answered(3, "correct"),
          bob: answered(1, "wrong", { out: true }),
          cat: gone
        }
      })
    );

    const answers = within(screen.getByRole("list", { name: "Answers" }));
    const line = (name) => answers.getByText(name).closest("li");
    expect(
      within(line("tester")).getByRole("img", { name: "Correct" })
    ).toBeInTheDocument();
    expect(
      within(line("bob")).getByRole("img", { name: "Wrong" })
    ).toBeInTheDocument();
    expect(answers.queryByText("cat")).not.toBeInTheDocument();
  });
});

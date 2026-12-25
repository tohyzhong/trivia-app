import "@testing-library/jest-dom";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  gameDescription,
  rulesetName
} from "../../src/components/game/gamelobby/gameRules.ts";
import {
  harness,
  installQuizHarness,
  openRound,
  closedRound,
  passTime,
  player,
  renderQuiz,
  runFrame,
  selection,
  urls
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

const question = { _id: "p1", question: "Name a meme with a cat" };

const open = (ruleset = "rarehunt") =>
  renderQuiz(openRound({ question }), "solo-knowledge", undefined, {}, ruleset);

const reveal = [
  { name: "Grumpy Cat", tier: "common", points: 10, players: ["a", "b", "c"] },
  { name: "Keyboard Cat", tier: "rare", points: 60, players: ["tester"] },
  { name: "Cat Bread", tier: "krillion", points: 200, players: ["d"] },
  { name: "Cat", tier: null, points: 0, players: ["e"] }
];

const closed = () =>
  renderQuiz(
    closedRound({
      question,
      reveal,
      playerStates: {
        tester: player({ score: 160, correctScore: 60, selectedOption: "x" })
      }
    }),
    "solo-knowledge",
    undefined,
    {},
    "rarehunt"
  );

describe("an open crowd round", () => {
  it.each([
    ["rarehunt", "The rarer your answer, the more it scores."],
    ["crowdmatch", "The more common your answer's tier, the more it scores."]
  ])("shows the prompt and how %s scores", async (ruleset, hint) => {
    await open(ruleset);

    expect(screen.getByText("Prompt 1 / 3")).toBeInTheDocument();
    expect(screen.getByText("Name a meme with a cat")).toBeInTheDocument();
    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  it("takes typed text and suggests nothing", async () => {
    await open();
    const box = screen.getByRole("textbox", { name: "Your answer" });

    fireEvent.change(box, { target: { value: "Keyboard Cat" } });
    await passTime(1000);
    expect(urls().filter((url) => url.includes("search"))).toEqual([]);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await passTime(0);

    expect(harness.requests).toContainEqual({
      url: expect.stringContaining("/api/lobby/submit/lobby-1"),
      body: { round: 1, option: "Keyboard Cat" }
    });
  });
});

describe("the reveal of a crowd round", () => {
  const rowOf = (name) => screen.getByText(name, { exact: true }).closest("li");

  it("names each answer's tier, players and points", async () => {
    await closed();

    expect(rowOf("Grumpy Cat")).toHaveTextContent("Common");
    expect(rowOf("Grumpy Cat")).toHaveTextContent("3 players");
    expect(rowOf("Grumpy Cat")).toHaveTextContent("+10");
    expect(rowOf("Cat Bread")).toHaveTextContent("One in a krillion");
    expect(rowOf("Cat Bread")).toHaveTextContent("1 player");
    expect(rowOf("Cat Bread")).toHaveTextContent("+200");
  });

  it("tags the player's own answer and an unlisted one", async () => {
    await closed();

    expect(within(rowOf("Keyboard Cat")).getByText("You")).toBeInTheDocument();
    expect(within(rowOf("Grumpy Cat")).queryByText("You")).toBeNull();
    expect(rowOf("Cat")).toHaveTextContent("Not on the list");
    expect(rowOf("Cat")).not.toHaveTextContent("+");
  });

  it("totals the score and offers the next prompt", async () => {
    await closed();

    expect(
      screen.getByText("Score: 160 (+60 Rare Hunt points)")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Next Prompt/ })
    ).toBeInTheDocument();
  });
});

const openWith = (stored) =>
  renderQuiz(
    openRound({ question, ownSelection: selection(stored, false) }),
    "solo-knowledge",
    undefined,
    {},
    "rarehunt"
  );

const box = () => screen.getByRole("textbox", { name: "Your answer" });
const statusOf = (text) => screen.getByText(text).closest('[role="status"]');

describe("what an open crowd round says about the answer", () => {
  const HINT = "Not locked in yet. You can still change your answer.";

  it("confirms a sent answer that is not locked, for a reconnect too", async () => {
    await openWith("Keyboard Cat");

    expect(box()).toHaveValue("Keyboard Cat");
    expect(statusOf("Submitted: Keyboard Cat")).toHaveTextContent(HINT);
  });

  it("shows the stored answer when time runs out while typing", async () => {
    await openWith("Maru");
    fireEvent.change(box(), { target: { value: "Nyan" } });

    await passTime(31000);
    await runFrame();

    expect(box()).toHaveValue("Maru");
    expect(statusOf("Submitted: Maru")).not.toHaveTextContent(HINT);
  });

  it("says in words when Confirm is not ready, and stops once it is", async () => {
    await open();

    expect(screen.getByText("Not ready")).toBeInTheDocument();

    fireEvent.change(box(), { target: { value: "Keyboard Cat" } });

    expect(screen.queryByText("Not ready")).not.toBeInTheDocument();
  });

  it("limits the answer to 100 characters and counts from 80", async () => {
    await open();
    expect(box()).toHaveAttribute("maxlength", "100");
    expect(box()).toHaveAttribute("placeholder", "Type your answer");

    fireEvent.change(box(), { target: { value: "a".repeat(79) } });
    expect(screen.queryByText("79 / 100")).toBeNull();

    fireEvent.change(box(), { target: { value: "a".repeat(80) } });
    expect(box()).toHaveAccessibleDescription("80 / 100");
  });
});

const revealState = (rows, overrides = {}) =>
  closedRound({
    question,
    reveal: rows,
    playerStates: { tester: player({ score: 0, correctScore: 0 }) },
    ...overrides
  });
const showReveal = (rows) =>
  renderQuiz(revealState(rows), "solo-knowledge", undefined, {}, "rarehunt");

describe("the reveal of a crowd round, at its edges", () => {
  it("shows a player who skipped no answer of their own", async () => {
    await showReveal(reveal.slice(0, 1));

    // The badge lives on the answer rows; the results panel names the player too.
    expect(
      within(screen.getByRole("list", { name: "Answers" })).queryByText("You")
    ).toBeNull();
    expect(
      screen.getByText("Score: 0 (+0 Rare Hunt points)")
    ).toBeInTheDocument();
  });

  it("says that nobody answered", async () => {
    await showReveal([]);

    expect(
      screen.getByText("Nobody answered this prompt.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Answers" })).toBeNull();
  });

  it("names an unlisted answer's tier in words", async () => {
    await showReveal(reveal);

    expect(screen.getByText("Not listed")).toBeInTheDocument();
  });

  it("is a tab stop only when it scrolls", async () => {
    await showReveal(reveal);
    expect(screen.queryByRole("group", { name: "Round answers" })).toBeNull();
    cleanup();

    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(500);
    await showReveal(reveal);

    expect(
      screen.getByRole("group", { name: "Round answers" })
    ).toHaveAttribute("tabindex", "0");
  });

  it("takes the focus the closing answer box leaves", async () => {
    const update = await open();
    box().focus();

    await update(revealState(reveal));

    expect(
      screen.getByRole("heading", { name: "Round answers" })
    ).toHaveFocus();
  });

  it("leaves the focus where the player put it elsewhere", async () => {
    const elsewhere = document.body.appendChild(
      document.createElement("input")
    );
    const update = await open();
    elsewhere.focus();

    await update(revealState(reveal));

    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
  });
});

describe("the crowd rules text", () => {
  it.each([
    ["rarehunt", "Rare Hunt", "krillion 200"],
    ["crowdmatch", "Crowd Match", "krillion 10"]
  ])("states what %s pays for each tier", (ruleset, name, last) => {
    const { rules, leaderboard } = gameDescription("versus-knowledge", ruleset);

    expect(rulesetName(ruleset)).toBe(name);
    expect(rules.join(" ")).toContain(last);
    expect(rules.join(" ")).toContain("Hint Boost");
    expect(rules.join(" ")).not.toContain("dropdown");
    expect(leaderboard).not.toMatch(/score/i);
  });
});

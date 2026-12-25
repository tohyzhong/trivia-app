import "@testing-library/jest-dom";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  API,
  open,
  picture,
  playing,
  refusal,
  stubServer,
  won
} from "./dailyHarness";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("today's puzzle while it loads", () => {
  it("shows a visible loading status until the puzzle arrives", async () => {
    stubServer({ "GET /api/daily/today": [new Promise(() => {})] });
    open();

    expect(await screen.findByRole("status")).toHaveTextContent("Loading.");
  });
});

describe("today's puzzle while it is being played", () => {
  it("shows the stage the server opened, the guesses so far and the streak, and no answer", async () => {
    stubServer({ "GET /api/daily/today": [playing] });
    open();

    expect(
      await screen.findByRole("heading", { name: "Daily Meme #111" })
    ).toBeInTheDocument();
    expect(screen.getByText("Guess 2 / 6")).toBeInTheDocument();
    expect(screen.getByText("Streak 4 days")).toBeInTheDocument();
    const image = await picture();
    expect(image).toHaveAttribute("src", `${API}/api/daily/2027-04-21/stage/2`);
    expect(image).toHaveAccessibleName("The meme, hidden: stage 2 of 6");
    const history = screen.getByRole("list", { name: "Your guesses" });
    expect(within(history).getByText("Gigachat")).toBeInTheDocument();
    expect(within(history).getByText("close")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText("The meme was")).not.toBeInTheDocument();
  });
});

const box = () => screen.findByRole("combobox", { name: "Your guess" });
const type = async (text) =>
  fireEvent.change(await box(), { target: { value: text } });
const enter = async () => fireEvent.keyDown(await box(), { key: "Enter" });

const afterMiss = {
  ...playing,
  guesses: [...playing.guesses, { text: "NPC", near: false }],
  stage: 3
};

describe("guessing", () => {
  it("sends one guess to the puzzle's own date, then shows what the server answers", async () => {
    const calls = stubServer({
      "GET /api/daily/today": [playing],
      "GET /api/knowledgelobby/search": [[]],
      "POST /api/daily/2027-04-21/guess": [afterMiss]
    });
    open();

    await type("NPC");
    await enter();
    await enter();

    expect(await screen.findByText("Guess 3 / 6")).toBeInTheDocument();
    expect(calls.filter((call) => call.key.startsWith("POST"))).toEqual([
      expect.objectContaining({ body: { text: "NPC" } })
    ]);
    expect(await picture()).toHaveAttribute(
      "src",
      `${API}/api/daily/2027-04-21/stage/3`
    );
    expect(screen.getByRole("status")).toHaveTextContent("NPC: wrong");
    expect(await box()).toHaveValue("");
  });

  it("sends once for Enter and a click, and keeps what was typed while the reply was slow", async () => {
    let answer;
    const calls = answerGuessWith(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    open();

    await guessNpc();
    fireEvent.click(screen.getByRole("button", { name: /^Guess/ }));
    await type("Chad");
    answer(afterMiss);

    expect(await screen.findByText("Guess 3 / 6")).toBeInTheDocument();
    expect(await box()).toHaveValue("Chad");
    expect(calls.filter((call) => call.key.startsWith("POST"))).toHaveLength(1);
  });
});

const answerGuessWith = (reply, reads = [playing]) =>
  stubServer({
    "GET /api/daily/today": reads,
    "GET /api/knowledgelobby/search": [[]],
    "POST /api/daily/2027-04-21/guess": [reply]
  });

const guessNpc = async () => {
  await type("NPC");
  await enter();
};

describe("refusals", () => {
  it("shows the server's refusal of a guess and keeps what was typed", async () => {
    answerGuessWith(refusal(400, "That guess uses a blocked word."));
    open();
    await guessNpc();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That guess uses a blocked word."
    );
    expect(await box()).toHaveValue("NPC");
    expect(screen.getByText("Guess 2 / 6")).toBeInTheDocument();
  });

  it("reads the puzzle again when a guess lost a race", async () => {
    answerGuessWith(refusal(409, "The puzzle changed, try again."), [
      playing,
      afterMiss
    ]);
    open();
    await guessNpc();

    expect(await screen.findByText("Guess 3 / 6")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The puzzle changed, try again."
    );
  });

  it("drops the refusal once the puzzle it reads again is finished", async () => {
    answerGuessWith(refusal(409, "The puzzle changed, try again."), [
      playing,
      won
    ]);
    open();
    await guessNpc();

    expect(
      await screen.findByRole("region", { name: "Result" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    [503, "No puzzle today.", "Play a game", "/play", false],
    [404, "Puzzle not found.", "Play a game", "/play", false],
    [
      403,
      "Create an account to play past puzzles.",
      "Sign up",
      "/auth/signup",
      true
    ]
  ])(
    "says so when the server answers %i for the puzzle",
    async (status, message, action, to, guest) => {
      stubServer({ "GET /api/daily/today": [refusal(status, message)] });
      open("/daily", { guest });

      expect(
        await screen.findByRole("heading", { name: message })
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: action })).toHaveAttribute(
        "href",
        to
      );
      expect(screen.queryByRole("img", { name: /meme/i })).toBeNull();
    }
  );

  // With no server time, the screen cannot know the day has ended: the server's refusal tells.
  it("keeps the puzzle on screen when a guest's guess is refused as a past one", async () => {
    answerGuessWith(refusal(403, "Create an account to play past puzzles."), [
      { ...playing, daily: undefined }
    ]);
    open("/daily", { guest: true, serverNow: null });
    await guessNpc();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Create an account to play past puzzles."
    );
    expect(screen.getByText("Guess 2 / 6")).toBeInTheDocument();
    expect(await picture()).toBeInTheDocument();
  });

  it("drops a puzzle that was withdrawn while it was being played", async () => {
    answerGuessWith(refusal(503, "No puzzle today."));
    open();
    await guessNpc();

    expect(
      await screen.findByRole("heading", { name: "No puzzle today." })
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("says why a puzzle could not be loaded and offers another try", async () => {
    stubServer({
      "GET /api/daily/today": [refusal(500, "Server error."), playing]
    });
    open();

    expect(await screen.findByRole("alert")).toHaveTextContent("Server error.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await picture()).toBeInTheDocument();
  });
});

describe("what the playing screen holds", () => {
  it("shows the answer nowhere, not in a picture's text or address either", async () => {
    stubServer({
      "GET /api/daily/today": [{ ...playing, answer: "Gigachad" }]
    });
    open();

    const image = await picture();
    expect(document.body).not.toHaveTextContent("Gigachad");
    expect(image.getAttribute("alt")).not.toContain("Gigachad");
    expect(image.getAttribute("src")).not.toContain("Gigachad");
  });

  it("says one day of a streak of one", async () => {
    stubServer({
      "GET /api/daily/today": [
        { ...playing, daily: { ...playing.daily, streak: 1 } }
      ]
    });
    open();

    expect(await screen.findByText("Streak 1 day")).toBeInTheDocument();
  });
});

describe("a guest at /daily", () => {
  it("plays to the end and is offered an account, with no record", async () => {
    stubServer({
      "GET /api/daily/today": [{ ...playing, daily: undefined }],
      "GET /api/knowledgelobby/search": [[]],
      "POST /api/daily/2027-04-21/guess": [{ ...won, daily: undefined }]
    });
    open("/daily", { guest: true });
    await type("Gigachad");
    await enter();

    expect(
      await screen.findByRole("region", { name: "Result" })
    ).toHaveTextContent("Gigachad");
    expect(screen.getByTestId("share-text").textContent).toBe(won.share);
    expect(screen.getByRole("link", { name: "Sign up" })).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Your record" })
    ).not.toBeInTheDocument();
  });
});

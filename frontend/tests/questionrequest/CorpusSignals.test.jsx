import "@testing-library/jest-dom";
import { describe, expect, it, beforeEach } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { json, signInAdmin } from "./adminDashboardHarness";
import {
  openSignals,
  page,
  paramsOf,
  posts,
  refuse,
  relabel,
  rowOf,
  section,
  serve,
  signalCalls,
  spelling,
  takenSpelling,
  toast,
  unplayed,
  wrongKey,
  wrongName
} from "./signalsHarness";

const DIFFICULTY = "Suggested difficulty";
const SPELLING = "Suggested accepted spelling";
const WRONG_KEY = "Possible wrong answer key";
const UNPLAYED = "Unplayed questions";
const DOGE = relabel.question.question;

const asked = () =>
  signalCalls()
    .map(paramsOf)
    .map(({ type, format, page: at }) => `${type} ${format} ${at}`);
const button = (row, name) => row.getByRole("button", { name });
const toKnowledge = () =>
  fireEvent.click(screen.getByRole("button", { name: "Knowledge" }));

beforeEach(signInAdmin);

describe("what the signals tab lists", () => {
  it("asks for the three Classic lists, then for the four Knowledge ones", async () => {
    serve();
    openSignals();
    await screen.findByText("No difficulty suggestions right now.");
    expect(asked().sort()).toEqual([
      "answer-key classic 0",
      "difficulty classic 0",
      "unplayed classic 0"
    ]);
    expect(screen.queryByRole("region", { name: SPELLING })).toBeNull();
    global.fetch.mockClear();

    toKnowledge();
    await screen.findByText("No spelling suggestions right now.");

    expect(asked().sort()).toEqual([
      "alias knowledge 0",
      "answer-key knowledge 0",
      "difficulty knowledge 0",
      "unplayed knowledge 0"
    ]);
    expect(screen.getByRole("button", { name: "Knowledge" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("shows the figures a Classic signal is judged by", async () => {
    serve({
      "difficulty classic 0": page([relabel]),
      "answer-key classic 0": page([wrongKey]),
      "unplayed classic 0": page([unplayed])
    });
    openSignals();

    const row = await rowOf(DIFFICULTY, DOGE);
    for (const text of ["212", "94%", "Apply", "Dismiss"])
      expect(row.getByText(text)).toBeInTheDocument();
    const cells = (found) =>
      found.getAllByRole("cell").map((cell) => cell.textContent);
    expect(cells(row)[3]).toBe("Difficulty 4, suggested 1Rank 3 of 80");

    const key = await rowOf(WRONG_KEY, wrongKey.question.question);
    expect(cells(key).slice(1, 5)).toEqual([
      "96",
      "11%",
      "Stored answer: option 2 (11 picks)Most picked: option 4 (58 picks)",
      "5"
    ]);
    const old = await rowOf(UNPLAYED, unplayed.question.question);
    expect(cells(old).slice(1, 4)).toEqual([
      "0",
      "N/A",
      "Last shown neverAdded 12 Mar 2025"
    ]);
    expect(button(old, "Edit question")).toBeInTheDocument();
  });

  it("shows a Knowledge signal's picture and the typed answers", async () => {
    serve({
      "alias knowledge 0": page([spelling]),
      "answer-key knowledge 0": page([wrongName])
    });
    openSignals();
    toKnowledge();

    const row = await rowOf(SPELLING, "Gigachad");
    expect(row.getByRole("img")).toHaveAttribute(
      "src",
      "http://api.test/api/pictures/k1"
    );
    expect(row.getAllByRole("cell")[3].textContent).toBe(
      "“gigachd” typed 7 timesNear miss of the answer"
    );
    const key = await rowOf(WRONG_KEY, "Gigachad");
    expect(key.getAllByRole("cell")[3].textContent).toBe(
      "Stored: Gigachad (9 correct)Typed most: “Chad” (52 times)"
    );
  });

  it("says why a spelling that is another answer cannot be applied", async () => {
    serve({ "alias knowledge 0": page([takenSpelling]) });
    openSignals();
    toKnowledge();

    const row = await rowOf(SPELLING, "Pepe the Frog");

    expect(button(row, "Apply")).toBeDisabled();
    expect(row.getAllByRole("cell")[3]).toHaveTextContent(
      "Another question's answer, so it cannot be applied"
    );
    expect(row.getByText("“pepe”")).toBeInTheDocument();
    expect(button(row, "Dismiss")).toBeEnabled();
  });

  it("appends the next page while the server says there is one", async () => {
    serve({
      "difficulty classic 0": page([relabel], true),
      "difficulty classic 1": page([
        relabel,
        { ...relabel, question: { ...wrongKey.question } }
      ])
    });
    openSignals();
    await rowOf(DIFFICULTY, DOGE);

    fireEvent.click(
      section(DIFFICULTY).getByRole("button", { name: "Load more" })
    );

    await rowOf(DIFFICULTY, wrongKey.question.question);
    expect(section(DIFFICULTY).getByText(DOGE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("says so when every top typed answer is a near miss", async () => {
    const evidence = {
      ...wrongName.evidence,
      topAnswers: [wrongName.evidence.topAnswers[0]]
    };
    serve({ "answer-key knowledge 0": page([{ ...wrongName, evidence }]) });
    openSignals();
    toKnowledge();

    const row = await rowOf(WRONG_KEY, "Gigachad");

    expect(row.getAllByRole("cell")[3]).toHaveTextContent(
      "Typed most: not in the top answers"
    );
  });

  it("shows a list that could not be loaded as that, not as empty", async () => {
    serve({ "difficulty classic 0": refuse("Server Error", 500) });
    openSignals();

    await screen.findByText("These suggestions could not be loaded.");

    expect(toast()).toBe("Server Error");
    expect(
      screen.queryByText("No difficulty suggestions right now.")
    ).toBeNull();
  });
});

describe("acting on a signal", () => {
  const open = async () => {
    const server = serve({ "difficulty classic 0": page([relabel]) });
    openSignals();
    return { server, row: await rowOf(DIFFICULTY, DOGE) };
  };
  const ref = { questionId: "c1", format: "classic", key: "difficulty:1" };

  it.each([
    ["Apply", "apply", ["answer-key", "difficulty", "unplayed"]],
    ["Dismiss", "dismiss", ["difficulty"]]
  ])(
    "%s changes that one signal and lists again",
    async (name, route, lists) => {
      const { server, row } = await open();
      let answer;
      server.onPost = () => new Promise((resolve) => (answer = resolve));
      global.fetch.mockClear();

      fireEvent.click(button(row, name));
      fireEvent.click(button(row, name));
      expect(button(row, name)).toHaveAttribute("aria-busy", "true");
      server.lists["difficulty classic 0"] = page();
      await act(async () => answer(json({ message: "Done." })));

      await screen.findByText("No difficulty suggestions right now.");
      expect(posts()).toEqual([[route, ref]]);
      expect(asked().sort()).toEqual(lists.map((list) => `${list} classic 0`));
    }
  );

  it("keeps the row and shows the server's message when the call fails", async () => {
    const { server, row } = await open();
    server.onPost = refuse("Server Error", 500);
    global.fetch.mockClear();

    fireEvent.click(button(row, "Apply"));

    await waitFor(() => expect(toast()).toBe("Server Error"));
    await waitFor(() =>
      expect(button(row, "Apply")).not.toHaveAttribute("aria-busy", "true")
    );
    expect(section(DIFFICULTY).getByText(DOGE)).toBeInTheDocument();
    expect(asked()).toEqual([]);
  });

  it.each([
    [409, "This signal is out of date."],
    [404, "Question not found."]
  ])(
    "reloads after a %i, so the signal leaves the list",
    async (status, said) => {
      const { server, row } = await open();
      server.onPost = refuse(said, status);
      server.lists["difficulty classic 0"] = page();

      fireEvent.click(button(row, "Apply"));

      await screen.findByText("No difficulty suggestions right now.");
      expect(toast()).toBe(said);
    }
  );

  it("lists every section again after an Apply, not after a Dismiss", async () => {
    const { row } = await open();
    global.fetch.mockClear();

    fireEvent.click(button(row, "Dismiss"));
    await waitFor(() => expect(asked()).toEqual(["difficulty classic 0"]));
    await waitFor(() => expect(button(row, "Apply")).not.toBeDisabled());
    global.fetch.mockClear();
    fireEvent.click(button(row, "Apply"));

    await waitFor(() =>
      expect(asked().sort()).toEqual([
        "answer-key classic 0",
        "difficulty classic 0",
        "unplayed classic 0"
      ])
    );
  });

  it("holds Load more while the lists load again after an Apply", async () => {
    const server = serve({
      "difficulty classic 0": page([relabel]),
      "unplayed classic 0": page([unplayed], true)
    });
    openSignals();
    const row = await rowOf(DIFFICULTY, DOGE);
    await rowOf(UNPLAYED, unplayed.question.question);
    const more = () =>
      section(UNPLAYED).getByRole("button", { name: "Load more" });
    let answer;
    server.lists["unplayed classic 0"] = () =>
      new Promise((resolve) => (answer = resolve));

    fireEvent.click(button(row, "Apply"));

    await waitFor(() => expect(more()).toHaveAttribute("aria-busy", "true"));
    await act(async () => answer(json(page([unplayed], true))));
    expect(more()).toHaveAttribute("aria-busy", "false");
  });

  it("drops a next page that answers after the list was reloaded", async () => {
    const server = serve({ "difficulty classic 0": page([relabel], true) });
    let late;
    server.lists["difficulty classic 1"] = () =>
      new Promise((resolve) => (late = resolve));
    openSignals();
    const row = await rowOf(DIFFICULTY, DOGE);

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    server.lists["difficulty classic 0"] = page();
    fireEvent.click(button(row, "Dismiss"));
    await screen.findByText("No difficulty suggestions right now.");
    await act(async () => late(json(page([relabel]))));

    expect(screen.queryByText(DOGE)).toBeNull();
  });
});

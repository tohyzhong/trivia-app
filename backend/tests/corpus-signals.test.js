import { describe, expect, it } from "vitest";
import { signalsOf } from "../game/corpusSignals.js";

const NOW = new Date("2030-06-01T00:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;

const daysAgo = (days) => new Date(NOW.getTime() - days * DAY_MS);

// A stored id starts with the second it was made in; the rest tells the questions apart.
const idOf = (k, createdDaysAgo = 1) =>
  Math.floor(daysAgo(createdDaysAgo).getTime() / 1000).toString(16) +
  k.toString(16).padStart(16, "0");

const question = (k, fields = {}) => ({
  _id: idOf(k),
  correctOption: 1,
  difficulty: 1,
  stats: { answered: 0, correct: 0 },
  ...fields
});

const signals = (type, format, questions, tallies = []) =>
  signalsOf(type, format, questions, tallies, NOW);

/** `[question number, signal key]` of each signal, in order. */
const flagged = (found, questions) =>
  found.map((signal) => [questions.indexOf(signal.question) + 1, signal.key]);

// Question k answered correctly 97 - 2 * (k - 1) times of 100: all rates differ, easiest first.
const ranked = (count, labelOf) =>
  Array.from({ length: count }, (_, i) =>
    question(i + 1, {
      difficulty: labelOf(i + 1),
      stats: { answered: 100, correct: 97 - 2 * i }
    })
  );

const swapLabels = (questions, ...pairs) => {
  for (const [a, b] of pairs) {
    const label = questions[a - 1].difficulty;
    questions[a - 1].difficulty = questions[b - 1].difficulty;
    questions[b - 1].difficulty = label;
  }
  return questions;
};

const fifthsOf6 = (k) => Math.floor((k - 1) / 6) + 1;
const fifthsOf5 = (k) => Math.floor((k - 1) / 5) + 1;
const oneToThree = (k) => (k <= 12 ? 1 : k <= 24 ? 2 : 3);

describe("difficulty signals", () => {
  it("matches the sorted labels to the questions sorted by correct rate, two apart or more", () => {
    const bank = swapLabels(ranked(30, fifthsOf6), [1, 30], [3, 15], [2, 9]);

    expect(flagged(signals("difficulty", "classic", bank), bank)).toEqual([
      [1, "difficulty:1"],
      [30, "difficulty:5"],
      [3, "difficulty:1"],
      [15, "difficulty:3"]
    ]);
  });

  it("shows the rate, both labels and the rank", () => {
    const bank = swapLabels(ranked(25, fifthsOf5), [1, 25]);

    const [first] = signals("difficulty", "classic", bank);

    expect(first).toEqual({
      key: "difficulty:1",
      type: "difficulty",
      format: "classic",
      question: bank[0],
      evidence: {
        answered: 100,
        correctRate: 0.97,
        label: 5,
        suggested: 1,
        rank: 1,
        of: 25,
        picks: {},
        topAnswers: [],
        reports: 0
      }
    });
  });

  it("needs 25 questions with 30 answers each", () => {
    const bank = swapLabels(ranked(25, fifthsOf5), [1, 25]);
    expect(flagged(signals("difficulty", "classic", bank), bank)).toEqual([
      [1, "difficulty:1"],
      [25, "difficulty:5"]
    ]);

    bank[24].stats = { answered: 29, correct: 14 };

    expect(signals("difficulty", "classic", bank)).toEqual([]);
  });

  it("raises nothing on an honestly labelled bank that has no hard labels", () => {
    const bank = ranked(30, oneToThree);

    expect(signals("difficulty", "classic", bank)).toEqual([]);

    swapLabels(bank, [1, 30]);
    expect(flagged(signals("difficulty", "classic", bank), bank)).toEqual([
      [1, "difficulty:1"],
      [30, "difficulty:3"]
    ]);
  });

  it("ranks questions with the same rate by their id", () => {
    const bank = ranked(25, fifthsOf5).map((q) => ({
      ...q,
      stats: { answered: 100, correct: 50 }
    }));

    expect(signals("difficulty", "classic", [...bank].reverse())).toEqual([]);
  });
});

const meme = (fields = {}) =>
  question(1, {
    correctOption: "Distracted Boyfriend",
    stats: { answered: 10, correct: 5 },
    ...fields
  });

const tally = (norm, count, nearMiss, fields = {}) => ({
  questionId: idOf(1),
  norm,
  sample: norm,
  count,
  nearMiss,
  ...fields
});

const keysOf = (found) => found.map((signal) => signal.key);

describe("accepted-spelling signals", () => {
  const typo = "distracted boyfreind";
  const found = (questions, tallies) =>
    keysOf(signals("alias", "knowledge", questions, tallies));

  it("flags a near miss typed 3 times", () => {
    expect(found([meme()], [tally(typo, 3, true)])).toEqual([`alias:${typo}`]);
  });

  it.each([
    ["typed twice", tally(typo, 2, true)],
    ["that is no near miss", tally(typo, 9, false)],
    ["stored as another kind of row", tally("x", 5, true, { kind: "prompt" })],
    ["of another question", tally(typo, 3, true, { questionId: idOf(2) })]
  ])("ignores a wrong answer %s", (_name, row) => {
    expect(found([meme()], [row])).toEqual([]);
  });

  it("ignores a spelling the question already accepts", () => {
    const accepting = meme({ aliases: [typo] });

    expect(found([accepting], [tally(typo, 3, true)])).toEqual([]);
  });

  it("lists the most typed first, with the five most typed answers as evidence", () => {
    const rows = [3, 8, 4, 6, 5, 7].map((count) =>
      tally(`miss ${count}`, count, true)
    );

    const all = signals("alias", "knowledge", [meme()], rows);

    expect(keysOf(all)).toEqual(
      [8, 7, 6, 5, 4, 3].map((count) => `alias:miss ${count}`)
    );
    expect(all[0].evidence.topAnswers).toEqual(
      [8, 7, 6, 5, 4].map((count) => ({
        sample: `miss ${count}`,
        count,
        nearMiss: true
      }))
    );
    expect(all[0].evidence).not.toHaveProperty("picks");
  });
});

describe("answer-key signals", () => {
  // Classic: the keyed option 1 picked `correct` times, the wrong option 2 `wrong` times.
  const classicKey = (answered, correct, wrong) =>
    question(1, {
      stats: { answered, correct, picks: { 1: correct, 2: wrong } }
    });

  it.each([
    [40, 12, 28, ["answer-key"]], // z = 16 / sqrt(40) = 2.53
    [40, 12, 20, []], // z = 8 / sqrt(32) = 1.41
    [40, 12, 24, ["answer-key"]], // z = 12 / sqrt(36) = 2.00
    [100, 25, 45, ["answer-key"]], // z = 20 / sqrt(70) = 2.39
    [100, 25, 40, []], // z = 15 / sqrt(65) = 1.86
    [29, 0, 29, []] // too few answers
  ])(
    "of %i classic answers, %i on the key and %i on another option, finds %j",
    (answered, correct, wrong, keys) => {
      const found = signals("answer-key", "classic", [
        classicKey(answered, correct, wrong)
      ]);

      expect(keysOf(found)).toEqual(keys);
    }
  );

  const knowledgeKey = (correct) => meme({ stats: { answered: 100, correct } });

  it.each([
    [20, 45, ["answer-key"]], // z = 25 / sqrt(65) = 3.10
    [30, 40, []], // z = 10 / sqrt(70) = 1.20
    [60, 40, []],
    [5, 39, []] // under 40% of the answers
  ])(
    "of 100 typed answers, %i right and %i the same wrong name, finds %j",
    (correct, count, keys) => {
      const found = signals(
        "answer-key",
        "knowledge",
        [knowledgeKey(correct)],
        [tally("cheems", count, false)]
      );

      expect(keysOf(found)).toEqual(keys);
    }
  );

  it("reads a near miss as a spelling and never as another key", () => {
    const rows = [tally("distracted boyfreind", 45, true)];

    expect(
      keysOf(signals("answer-key", "knowledge", [knowledgeKey(20)], rows))
    ).toEqual([]);
    expect(
      keysOf(signals("alias", "knowledge", [knowledgeKey(20)], rows))
    ).toEqual(["alias:distracted boyfreind"]);
  });

  it("never reads another kind of row as a wrong answer", () => {
    const rows = [tally("cheems", 45, false, { kind: "prompt" })];

    expect(
      signals("answer-key", "knowledge", [knowledgeKey(20)], rows)
    ).toEqual([]);
  });

  it("lists the widest margin first", () => {
    const bank = [28, 34, 30].map((wrong, i) =>
      question(i + 1, {
        stats: { answered: 40, correct: 4, picks: { 1: 4, 3: wrong } }
      })
    );

    const found = signals("answer-key", "classic", bank);

    expect(flagged(found, bank)).toEqual([
      [2, "answer-key"],
      [3, "answer-key"],
      [1, "answer-key"]
    ]);
    expect(found[0].evidence.picks).toEqual({ 1: 4, 3: 34 });
  });
});

describe("unplayed signals", () => {
  const shown = (days, fields = {}) =>
    question(1, {
      stats: { answered: 1, correct: 1, lastShownAt: daysAgo(days) },
      ...fields
    });
  const neverShown = (createdDaysAgo) => ({
    _id: idOf(1, createdDaysAgo),
    correctOption: 1,
    difficulty: 1
  });
  const found = (q) => keysOf(signals("unplayed", "classic", [q]));

  it.each([
    ["shown 181 days ago", shown(181), ["unplayed"]],
    ["shown 180 days ago", shown(180), []],
    ["shown 179 days ago", shown(179), []],
    ["never shown and made 200 days ago", neverShown(200), ["unplayed"]],
    ["never shown and made yesterday", neverShown(1), []],
    ["retired", shown(400, { retired: true }), []],
    ["not approved", shown(400, { approved: false }), []]
  ])("judges a question %s", (_name, q, keys) => {
    expect(found(q)).toEqual(keys);
  });

  it("lists the longest unplayed first, with when it was last shown", () => {
    const bank = [200, 400, 300].map((days, i) =>
      question(i + 1, { stats: { lastShownAt: daysAgo(days) } })
    );

    const all = signals("unplayed", "knowledge", bank);

    expect(flagged(all, bank)).toEqual([
      [2, "unplayed"],
      [3, "unplayed"],
      [1, "unplayed"]
    ]);
    expect(all[0].evidence).toEqual({
      answered: 0,
      correctRate: null,
      topAnswers: [],
      reports: 0,
      lastShownAt: daysAgo(400)
    });
  });
});

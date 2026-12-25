import fc from "fast-check";
import { readingWindowMs } from "../../game/quickDraw.js";
import { roundScores } from "../../game/roundScores.js";
import { twentyqScores } from "../../game/twentyq.js";
import { computeSettlements, progressUpdate } from "../../game/settlement.js";
import { countedRounds } from "../../game/rulesets.js";
import { xpMultiplier } from "../../game/progression.js";

// Match harnesses for progression.collusion.test.js: they play whole matches through the real
// round scorers, so the stored scores and marks are what honest play of the generated answers
// can produce — never a hand-written state. The honest-ceiling assertions live here too, so the
// test file stays within its size cap and holds the pins alone.

export const OPENED = new Date("2030-01-01T00:00:00Z");

const CLASSIC_QUESTION = { question: "Which one?", correctOption: 1 };
const KNOWLEDGE_QUESTION = {
  question: "Name the meme",
  correctOption: "Gigachad"
};

export const BANK_SETTINGS = { numQuestions: 10, timePerQuestion: 30 };

export const seats = (players) =>
  Array.from({ length: players }, (_, seat) => `p${seat + 1}`);

/**
 * The answer one seat gives in a bank round: `intent` correct, wrong or none, `seconds` after the
 * round opened. Null for no answer.
 * @param {boolean} knowledge
 * @param {{ intent: string, seconds: number }} play
 */
export const bankAnswer = (knowledge, { intent, seconds }) => {
  if (intent === "none") return null;
  const option =
    intent === "correct"
      ? (knowledge ? KNOWLEDGE_QUESTION : CLASSIC_QUESTION).correctOption
      : knowledge
        ? "Wrong meme"
        : 2;
  return { option, at: new Date(+OPENED + seconds * 1000) };
};

/**
 * Plays every bank round (points, Quick Draw, Last Meme Standing, co-op, teams) through the real
 * scorer and returns the stored states and, for co-op, the team's score.
 * @param {string} gameType
 * @param {Record<string, unknown>} settings the gameSettings as they are stored
 * @param {string[]} names the roster, in seat order
 * @param {(number: number) => Record<string, { option: unknown, at: Date } | null>} perRound
 */
export function playBank(gameType, settings, names, perRound) {
  const knowledge = gameType.endsWith("-knowledge");
  const question = knowledge ? KNOWLEDGE_QUESTION : CLASSIC_QUESTION;
  const readingMs =
    (settings.ruleset ?? "points") === "quickdraw"
      ? readingWindowMs(question, knowledge ? "knowledge" : "classic")
      : undefined;
  let playerStates = {};
  let team = {};
  for (let number = 1; number <= settings.numQuestions; number++) {
    const scored = roundScores(
      {
        gameType,
        players: Object.fromEntries(names.map((name) => [name, {}])),
        gameSettings: settings,
        gameState: {
          playerStates,
          round: number,
          lastUpdate: OPENED,
          question,
          answers: perRound(number),
          ...(readingMs !== undefined && { readingMs }),
          team
        }
      },
      OPENED
    );
    playerStates = scored["gameState.playerStates"];
    if (scored["gameState.team"]) team = scored["gameState.team"];
  }
  return { playerStates, team };
}

/**
 * Plays the prompt rounds of Rare Hunt or Crowd Match through the real scorer.
 * @param {Record<string, unknown>} settings
 * @param {string[]} names
 * @param {unknown[]} promptDocs one per round
 * @param {(number: number) => Record<string, { option: string }>} perRound
 */
export function playPrompts(settings, names, promptDocs, perRound) {
  let playerStates = {};
  for (let number = 1; number <= settings.numQuestions; number++) {
    const scored = roundScores(
      {
        gameType: "solo-knowledge",
        players: Object.fromEntries(names.map((name) => [name, {}])),
        gameSettings: settings,
        gameState: {
          playerStates,
          round: number,
          promptDocs,
          answers: perRound(number)
        }
      },
      OPENED
    );
    playerStates = scored["gameState.playerStates"];
  }
  return playerStates;
}

/** `count` prompts that all list one answer of one tier. */
export const promptDocs = (name, tier, count) =>
  Array.from({ length: count }, () => ({
    _id: `${tier}-prompt`,
    question: "Name one",
    answers: [{ name, tier, aliases: [] }]
  }));

/**
 * Plays the rounds of Meme 20 Questions through the real scorer, from the round state the
 * ask, guess and solve routes would have built.
 * @param {Record<string, unknown>} settings
 * @param {string[]} names
 * @param {(number: number) => { asked: unknown[], guesses: Record<string, string[]>,
 *   solved: Record<string, { left: number }> }} perRound
 */
export function playTwentyq(settings, names, perRound) {
  let playerStates = {};
  for (let number = 1; number <= settings.numQuestions; number++) {
    const scored = twentyqScores({
      players: Object.fromEntries(names.map((name) => [name, {}])),
      gameState: { round: number, twentyq: perRound(number), playerStates }
    });
    playerStates = scored["gameState.playerStates"];
  }
  return playerStates;
}

/**
 * A finished lobby of one match, as `computeSettlements` reads it from the store.
 * @param {string} gameType
 * @param {Record<string, unknown>} settings
 * @param {string[]} names
 * @param {Record<string, unknown>} playerStates
 * @param {Record<string, unknown>} extra extra gameState fields (team, squads, promptDocs)
 */
export const finished = (
  gameType,
  settings,
  names,
  playerStates,
  extra = {}
) => ({
  lobbyId: "collusion",
  gameType,
  gameSettings: settings,
  gameState: {
    startedAt: new Date(1000),
    roster: names,
    round: settings.numQuestions,
    playerStates,
    questionCategories: Array(settings.numQuestions).fill("General"),
    ...extra
  }
});

// The honest ceiling H of one match: 2 finish XP and 5 correct XP per question,
// so 7 x total, plus 50 on the day's first match, all times the prestige multiplier.
const honestXpCeiling = (total, prestige) =>
  (7 * total + 50) * xpMultiplier(prestige);

// Coins never pay more than the mode's own ceiling (C7): the best honest match of 10 questions.
export const COIN_CEILING = {
  points: 13,
  quickdraw: 13,
  lives: 13,
  rarehunt: 20,
  crowdmatch: 10,
  twentyq: 10,
  coop: 13
};

/**
 * Every account of a finished match stays within H and its mode's coin ceiling, whatever
 * prestige the profile holds.
 * @param {Record<string, unknown>} fin
 * @param {number} ceilingCoins
 */
export const expectHonest = (fin, ceilingCoins) => {
  const total = countedRounds(fin);
  for (const settlement of computeSettlements(fin, OPENED)) {
    expect(settlement.xp).not.toBeNull();
    for (const prestige of [0, 10]) {
      const { xpGained } = progressUpdate({ prestige }, settlement.xp, OPENED);
      expect(xpGained).toBeGreaterThanOrEqual(0);
      expect(xpGained).toBeLessThanOrEqual(
        honestXpCeiling(total, prestige) + 1e-9
      );
    }
    expect(settlement.currency).toBeGreaterThanOrEqual(0);
    expect(settlement.currency).toBeLessThanOrEqual(ceilingCoins);
  }
};

const play = fc.record({
  intent: fc.constantFrom("correct", "wrong", "none"),
  seconds: fc.integer({ min: 1, max: 29 })
});

const playsFor = (players, rounds) =>
  fc.array(fc.array(play, { minLength: players, maxLength: players }), {
    minLength: rounds,
    maxLength: rounds
  });

const bankAnswers = (knowledge, names, matrix, number) =>
  Object.fromEntries(
    names.flatMap((name, seat) => {
      const made = bankAnswer(knowledge, matrix[number - 1][seat]);
      return made ? [[name, made]] : [];
    })
  );

/**
 * A fast-check property over generated lobbies of one bank family: every account stays within H
 * and its mode's coin ceiling.
 * @param {string} gameType
 * @param {Record<string, unknown>} settings
 * @param {number} players
 * @param {number} ceilingCoins
 */
export const honestBank = (gameType, settings, players, ceilingCoins) => {
  const names = seats(players);
  const knowledge = gameType.endsWith("-knowledge");
  return fc.property(playsFor(players, settings.numQuestions), (matrix) => {
    const { playerStates, team } = playBank(gameType, settings, names, (n) =>
      bankAnswers(knowledge, names, matrix, n)
    );
    const extra = {};
    if (team.teamScore !== undefined) extra.team = team;
    if (settings.teams)
      extra.squads = {
        A: names.slice(0, players / 2),
        B: names.slice(players / 2)
      };
    expectHonest(
      finished(gameType, settings, names, playerStates, extra),
      ceilingCoins
    );
  });
};

// A match of `rounds` questions where every player answers correctly `seconds` after the open.
export const perfect = (players, rounds, seconds = 0) =>
  Array.from({ length: rounds }, () =>
    Array.from({ length: players }, () => ({ intent: "correct", seconds }))
  );

/**
 * A finished bank lobby of one match played from a fixed answer matrix.
 * @param {string} gameType
 * @param {Record<string, unknown>} settings
 * @param {number} players
 * @param {{ intent: string, seconds: number }[][]} matrix one row per round
 * @param {(names: string[]) => Record<string, unknown>} [extraOf]
 */
export const bankLobbyOf = (
  gameType,
  settings,
  players,
  matrix,
  extraOf = () => ({})
) => {
  const names = seats(players);
  const knowledge = gameType.endsWith("-knowledge");
  const { playerStates, team } = playBank(gameType, settings, names, (number) =>
    bankAnswers(knowledge, names, matrix, number)
  );
  return finished(gameType, settings, names, playerStates, {
    ...(team.teamScore !== undefined && { team }),
    ...extraOf(names)
  });
};

export const settled = (fin) => computeSettlements(fin, OPENED);

// A match of 10 questions where every player answers correctly, one per given speed.
export const sides = (...seconds) =>
  Array.from({ length: 10 }, () =>
    seconds.map((each) => ({ intent: "correct", seconds: each }))
  );

const promptRound = fc.constantFrom("listed", "junk", "none");
const promptPlays = fc.array(
  fc.array(promptRound, { minLength: 2, maxLength: 2 }),
  { minLength: 10, maxLength: 10 }
);

/**
 * A fast-check property over generated Rare Hunt and Crowd Match lobbies: every account stays
 * within H and its mode's coin ceiling.
 * @param {string} ruleset
 * @param {string} tier the tier the prompts' one listed answer pays
 * @param {number} ceilingCoins
 */
export const honestPrompts = (ruleset, tier, ceilingCoins) => {
  const settings = { ...BANK_SETTINGS, ruleset };
  const names = seats(2);
  const docs = promptDocs("Listed answer", tier, 10);
  return fc.property(promptPlays, (matrix) => {
    const states = playPrompts(settings, names, docs, (number) =>
      Object.fromEntries(
        names.flatMap((name, seat) => {
          const typed = matrix[number - 1][seat];
          return typed === "none"
            ? []
            : [
                [
                  name,
                  {
                    option: typed === "listed" ? "Listed answer" : "Junk answer"
                  }
                ]
              ];
        })
      )
    );
    expectHonest(
      finished("solo-knowledge", settings, names, states, {
        promptDocs: docs
      }),
      ceilingCoins
    );
  });
};

const memeRound = fc.record({
  solved: fc.option(fc.integer({ min: 0, max: 20 })),
  active: fc.boolean()
});
const memePlays = fc.array(
  fc.array(memeRound, { minLength: 2, maxLength: 2 }),
  {
    minLength: 5,
    maxLength: 5
  }
);

/** The same ceiling property over generated Meme 20 Questions lobbies. */
export const honestTwentyq = () => {
  const settings = {
    numQuestions: 5,
    timePerQuestion: 120,
    ruleset: "twentyq"
  };
  const names = seats(2);
  return fc.property(memePlays, (matrix) => {
    const states = playTwentyq(settings, names, (number) => {
      const round = { asked: [], guesses: {}, solved: {} };
      names.forEach((name, seat) => {
        const pick = matrix[number - 1][seat];
        if (pick.solved !== null) round.solved[name] = { left: pick.solved };
        else if (pick.active) round.guesses[name] = ["Nope"];
      });
      return round;
    });
    expectHonest(
      finished("solo-knowledge", settings, names, states),
      COIN_CEILING.twentyq
    );
  });
};

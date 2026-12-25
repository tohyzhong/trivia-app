import { describe, expect, it } from "vitest";
import { coinsFor, scoreRound, scoreTeamRound } from "../game/rules.js";
import { computeSettlements } from "../game/settlement.js";
import { NOW, coopLobby } from "./helpers/settlementLobby.js";

const SCORE = "leaderboardStats.classic.coop.overall.score";
const members = (count) => Array.from({ length: count }, (_, i) => `p${i}`);
const paid = (settlements) =>
  settlements.map((s) => [s.currency, s.result.coins, s.inc[SCORE]]);

describe("co-op coins", () => {
  // Coins: one per 100 of half the team score, whatever the team size. Leaderboard points stay
  // the per-player share of the team score.
  it.each([
    [4, 850, 4, 213],
    [2, 850, 4, 425],
    [6, 1038, 5, 173],
    [3, 199, 0, 66]
  ])(
    "pays each of %i players of a team scoring %i %i coins",
    (size, teamScore, coins, points) => {
      const settlements = computeSettlements(
        coopLobby(teamScore, members(size)),
        NOW
      );

      expect(paid(settlements)).toEqual(
        Array(size).fill([coins, coins, points])
      );
    }
  );

  it("pays a player who left nothing and halves the score for those who stayed", () => {
    const settlements = computeSettlements(
      coopLobby(850, members(3), ["gone"]),
      NOW
    );

    // 850 / 3 stayers = 283 points each.
    expect(paid(settlements)).toEqual([
      ...Array(3).fill([4, 4, 283]),
      [0, 0, 0]
    ]);
  });
});

// Ten questions, each answered correctly the moment it opens; `doubled` lists the rounds played
// with Double Points.
const OPENED = new Date("2030-01-01T00:00:00Z");
const ROUND_NUMBERS = Array.from({ length: 10 }, (_, i) => i + 1);
const round = (number) => ({
  format: "classic",
  number,
  openedAt: OPENED,
  limitMs: 10000,
  now: OPENED
});
const question = { correctOption: 1 };
const answers = (names) =>
  Object.fromEntries(names.map((name) => [name, { option: 1, at: OPENED }]));
const powerups = (doubled, number) => ({
  "Double Points": doubled.includes(number)
});

function soloScore(doubled) {
  let state = {};
  for (const number of ROUND_NUMBERS) {
    const players = { a: { ...state, powerups: powerups(doubled, number) } };
    state = scoreRound(players, answers(["a"]), question, round(number)).a;
  }
  return state.score;
}

function teamScoreOf(names, doubled) {
  let team = {};
  for (const number of ROUND_NUMBERS) {
    const players = Object.fromEntries(
      names.map((name) => [name, { powerups: powerups(doubled, number) }])
    );
    ({ team } = scoreTeamRound(
      players,
      answers(names),
      question,
      round(number),
      team
    ));
  }
  return team.teamScore;
}

describe("co-op against solo", () => {
  // 100 a question, plus a streak bonus of 10 to 50 from the second: 1,000 + 350 = 1,350.
  // Double Points adds 100 for each round it is played on.
  it.each([
    ["the best round", [10], 1450, 7],
    ["every round", ROUND_NUMBERS, 2350, 11]
  ])(
    "never pays a member more than solo, with Double Points on %s",
    (_label, doubled, expectedTeam, expectedCoins) => {
      const solo = soloScore([]);
      const team = teamScoreOf(members(2), doubled);
      const [member] = computeSettlements(coopLobby(team, members(2)), NOW);

      expect([solo, team]).toEqual([1350, expectedTeam]);
      expect(team).toBeLessThanOrEqual(2 * solo);
      expect(member.currency).toBe(expectedCoins);
      expect(member.currency).toBeLessThanOrEqual(coinsFor(solo));
    }
  );
});

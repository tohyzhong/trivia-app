import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  BASE_CURRENCY,
  ROUNDS,
  givePlayersCurrency,
  profileOf
} from "./helpers/finishedMatch.js";
import { settleMatch } from "../game/settlement.js";
import Profile from "../models/Profile.js";
import { createUser } from "./helpers/users.js";
import { balanceOf } from "../game/wallet.js";
import { lobby } from "./helpers/settlementLobby.js";
import { concurrently } from "./helpers/concurrently.js";

const overall = (profile) => profile.leaderboardStats.classic.versus.overall;

// A two-player match played over HTTP: the host answers every round correctly, the guest as
// `guestAnswer` says (null: no answer).
async function playMatch(guestAnswer) {
  const lobby = await createLobby({ type: "versus-classic", members: 2 });
  const [host, guest] = lobby.players;
  await givePlayersCurrency(lobby);
  await lobby.start();
  for (let round = 1; round <= ROUNDS; round++) {
    const correct = await lobby.correctOption();
    await lobby.submit(host, correct);
    const option = guestAnswer(correct);
    if (option !== null) await lobby.submit(guest, option);
    await lobby.lockAll();
    if (option === null) {
      // A player with no answer cannot lock in, so the round closes when its time is up.
      await lobby.openedSecondsAgo(120);
      await lobby.closeDue();
    }
    await lobby.advance(host);
    await lobby.advance(guest, { round });
  }
  return { host: await profileOf(host), guest: await profileOf(guest) };
}

describe("a versus win over a match that was played", () => {
  it("is not counted against an opponent who answered nothing", async () => {
    const { host, guest } = await playMatch(() => null);

    expect(host.matchHistory).toHaveLength(1);
    expect(host.matchHistory[0]).toMatchObject({ state: "1st", color: "win" });
    expect(overall(host)).toMatchObject({ totalMatches: 1, wonMatches: 0 });
    expect(balanceOf(host)).toBe(
      BASE_CURRENCY + Math.floor(overall(host).score / 100)
    );
    expect(overall(guest)).toMatchObject({ totalMatches: 1, wonMatches: 0 });
  });

  it("is counted against an opponent who answered every round wrongly", async () => {
    const { host } = await playMatch((correct) => (correct === 1 ? 2 : 1));

    expect(overall(host)).toMatchObject({ totalMatches: 1, wonMatches: 1 });
  });
});

const NOON = new Date("2026-03-01T12:00:00Z");
const WRONG = { 1: "wrong", 2: "wrong", 3: "wrong" };
const RIGHT = { 1: "correct", 2: "correct", 3: "correct" };

let matches = 0;
// A finished versus match of the players in `scores`; each played unless `marks` says.
const match = (scores, { marks = {}, numQuestions = 3 } = {}) => ({
  ...lobby({
    gameType: "versus-classic",
    settings: { numQuestions },
    roster: Object.keys(scores),
    startedAt: new Date(++matches),
    playerStates: Object.fromEntries(
      Object.entries(scores).map(([name, score]) => [
        name,
        { score, answerHistory: marks[name] ?? (score > 0 ? RIGHT : WRONG) }
      ])
    )
  }),
  lobbyId: "wins"
});

const settle = (scores, { now = NOON, ...options } = {}) =>
  settleMatch(match(scores, options), now);

const users = (...names) =>
  Promise.all(names.map((username) => createUser({ username })));

const statsOf = async (username) =>
  overall(await Profile.collection.findOne({ username }));

const winsOf = async (username) => (await statsOf(username)).wonMatches;

describe("wins against one opponent in a day", () => {
  it("counts the first 3 and not the 4th, paying every match in full", async () => {
    await users("main", "alt");

    let levelCoins = 0;
    for (let match = 1; match <= 4; match++) {
      const credited = await settle({ main: 300, alt: 0 });
      const mainCredited = credited.find(({ username }) => username === "main");
      levelCoins += mainCredited.xp?.levelCoins ?? 0;
      if (match <= 3) expect(await winsOf("main")).toBe(match);
    }

    const main = await Profile.collection.findOne({ username: "main" });
    expect(overall(main)).toMatchObject({
      wonMatches: 3,
      totalMatches: 4,
      score: 1200
    });
    // Every match pays its 3 coins in full — the win cap never reduces the payment — and the
    // wallet holds those plus whatever the XP's level rewards added.
    expect(balanceOf(main)).toBe(12 + levelCoins);
    expect(main.matchHistory.map((m) => m.color)).toEqual(Array(4).fill("win"));
  });

  it("counts them again from 00:00 UTC", async () => {
    await users("main", "alt");
    const before = { now: new Date("2026-03-01T23:59:00Z") };
    for (let match = 1; match <= 4; match++) {
      await settle({ main: 300, alt: 0 }, before);
    }
    expect(await winsOf("main")).toBe(3);

    await settle(
      { main: 300, alt: 0 },
      { now: new Date("2026-03-02T00:01:00Z") }
    );

    expect(await winsOf("main")).toBe(4);
  });
});

describe("who a win is counted against", () => {
  it.each([
    [3, 2, 1],
    [3, 1, 0],
    [10, 5, 1],
    [10, 4, 0]
  ])(
    "needs right or wrong answers in half of %i rounds, rounded up: %i answered",
    async (numQuestions, answered, wins) => {
      await users("main", "alt");
      const marks = Object.fromEntries(
        Array.from({ length: numQuestions }, (_, i) => [
          i + 1,
          i < answered ? "wrong" : "missing"
        ])
      );

      await settle(
        { main: 300, alt: 0 },
        { numQuestions, marks: { alt: marks } }
      );

      expect(await winsOf("main")).toBe(wins);
    }
  );

  it("counts 3 wins for each of two friends over 10 matches", async () => {
    await users("ann", "bob");

    for (let i = 0; i < 10; i++) {
      await settle(i % 2 ? { ann: 300, bob: 200 } : { ann: 200, bob: 300 });
    }

    expect(await winsOf("ann")).toBe(3);
    expect(await winsOf("bob")).toBe(3);
  });

  it("keeps counting a 6-player win while one opponent who played is under 3", async () => {
    await users("top", "f1", "f2", "idle", "f3", "f4");
    const six = { top: 600, f1: 500, f2: 400, idle: 0, f3: 0, f4: 0 };
    const idle = { marks: { idle: {}, f3: {}, f4: {} } };
    for (let i = 0; i < 3; i++) await settle({ top: 300, f1: 0 });

    // f1 is used up; f2 is not, for three more wins.
    for (let i = 0; i < 4; i++) await settle(six, idle);

    expect(await winsOf("top")).toBe(6);
  });

  it("counts a 6-player win against every opponent who played", async () => {
    await users("top", "f1", "f2");
    for (let i = 0; i < 3; i++) await settle({ top: 300, f1: 200, f2: 0 });

    await settle({ top: 300, f1: 0 });
    await settle({ top: 300, f2: 0 });

    expect(await winsOf("top")).toBe(3);
  });

  it("does not count one against a name that cannot hold a daily count", async () => {
    await users("main", "old.name");

    await settle({ main: 300, "old.name": 0 });

    expect(await winsOf("main")).toBe(0);
  });
});

describe("the daily count under repeated and concurrent settlements", () => {
  it("counts one of two matches settled together when 2 wins are already counted", async () => {
    await users("main", "alt");
    for (let i = 0; i < 2; i++) await settle({ main: 300, alt: 0 });

    await concurrently(2, () => settle({ main: 300, alt: 0 }));

    expect(await statsOf("main")).toMatchObject({
      wonMatches: 3,
      totalMatches: 4
    });
  });

  it("counts 3 of 6 matches settled together as a day starts", async () => {
    await users("main", "alt");

    await concurrently(6, () => settle({ main: 300, alt: 0 }));

    expect(await winsOf("main")).toBe(3);
  });

  it("counts a match once however often it is settled", async () => {
    await users("main", "alt");
    const finished = match({ main: 300, alt: 0 });
    for (let i = 0; i < 4; i++) await settleMatch(finished, NOON);
    for (let i = 0; i < 3; i++) await settle({ main: 300, alt: 0 });

    expect(await statsOf("main")).toMatchObject({
      wonMatches: 3,
      totalMatches: 4
    });
  });

  it("keeps the new day's count when a settlement of the day before arrives late", async () => {
    await users("main", "alt");
    await settle({ main: 300, alt: 0 });

    await settle(
      { main: 300, alt: 0 },
      { now: new Date("2026-02-28T23:59:00Z") }
    );
    expect(await winsOf("main")).toBe(1);

    // The day's first win still counts: two more are left, not three.
    for (let i = 0; i < 3; i++) await settle({ main: 300, alt: 0 });

    expect(await statsOf("main")).toMatchObject({
      wonMatches: 3,
      totalMatches: 5
    });
  });

  it("never counts more than 3 wins a day between two accounts, and pays every match", async () => {
    const side = fc.record({
      score: fc.constantFrom(0, 100, 250),
      played: fc.boolean()
    });
    const matchesOfADay = fc.array(fc.record({ a: side, b: side }), {
      maxLength: 10
    });
    let pair = 0;

    await fc.assert(
      fc.asyncProperty(matchesOfADay, fc.boolean(), async (day, together) => {
        pair += 1;
        const names = { a: `left${pair}`, b: `right${pair}` };
        await users(names.a, names.b);
        const finish = ({ a, b }) =>
          settle(
            { [names.a]: a.score, [names.b]: b.score },
            {
              marks: {
                [names.a]: a.played ? WRONG : {},
                [names.b]: b.played ? WRONG : {}
              }
            }
          );
        if (together) await concurrently(day.length, (i) => finish(day[i]));
        else for (const each of day) await finish(each);

        for (const [me, other] of [
          ["a", "b"],
          ["b", "a"]
        ]) {
          if (day.length === 0) continue;
          const profile = await Profile.collection.findOne({
            username: names[me]
          });
          // Two players: a win is a score above 0 that the other's does not beat.
          const wins = day.filter(
            (m) =>
              m[me].score > 0 &&
              m[me].score >= m[other].score &&
              m[other].played
          ).length;
          const points = day.reduce((sum, m) => sum + m[me].score, 0);
          const coins = day.reduce(
            (sum, m) => sum + Math.floor(m[me].score / 100),
            0
          );
          expect(overall(profile)).toMatchObject({
            wonMatches: Math.min(wins, 3),
            totalMatches: day.length,
            score: points
          });
          expect(balanceOf(profile)).toBe(coins);
        }
      }),
      { numRuns: 25 }
    );
  });
});

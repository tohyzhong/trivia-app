import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { judgeNearMisses } from "../game/judge.js";
import { scoreRound, scoreTeamRound } from "../game/rules.js";
import JevUsage from "../models/JevUsage.js";
import JudgedAnswer from "../models/JudgedAnswer.js";
import { fakeClient, useJev } from "./helpers/jevFake.js";
import {
  lobbyWith,
  says,
  stored,
  useFreshQuestion
} from "./helpers/judgeLobby.js";

useJev();
useFreshQuestion();

const BRIAN = { correctOption: "Bad Luck Brian" };
const round = (accepted, extra) => ({
  format: "knowledge",
  number: 2,
  openedAt: 0,
  limitMs: 60_000,
  accepted,
  ...extra
});

describe("a round scored with accepted answers", () => {
  it("counts an accepted answer as correct, with its speed and streak points", () => {
    const players = { ann: { score: 100, answerHistory: { 1: "correct" } } };
    const answers = { ann: { option: "Bad luck brain", at: 1000 } };

    const { ann } = scoreRound(
      players,
      answers,
      BRIAN,
      round(new Set(["badluckbrain"]))
    );

    // 100 for an answer inside 3 s, 10 for the one correct round before it.
    expect(ann).toEqual({
      score: 210,
      correctScore: 100,
      streakBonus: 10,
      answerHistory: { 1: "correct", 2: "correct" }
    });
  });

  it("counts an accepted spelling for the team, as its own vote group", () => {
    const answers = {
      ann: { option: "bad luck brain" },
      bob: { option: "bad luck brain" },
      cat: { option: "doge" }
    };

    const { players, team } = scoreTeamRound(
      { ann: {}, bob: {}, cat: {} },
      answers,
      BRIAN,
      round(new Set(["badluckbrain"]), { number: 1, now: 1000 }),
      {}
    );

    expect(team.teamCorrectScore).toBe(100);
    expect(team.teamAnswerHistory[1]).toEqual([
      "correct",
      { "bad luck brain": ["ann", "bob"], doge: ["cat"] }
    ]);
    expect(players.ann.answerHistory[1]).toBe("correct");
    expect(players.cat.answerHistory[1]).toBe("wrong");
  });
});

describe("judging near misses", () => {
  it("accepts a near miss the judge is 0.9 sure of or more, and stores it", async () => {
    const client = fakeClient();

    const accepted = await judgeNearMisses(
      lobbyWith({ ann: "Bad luck brain!" })
    );

    expect([...accepted]).toEqual(["badluckbrain"]);
    expect(await stored()).toEqual([
      { norm: "bad luck brain", accepted: true }
    ]);
    // The date is what the 180-day expiry goes by.
    expect((await JudgedAnswer.findOne().lean()).at).toBeInstanceOf(Date);
    const [{ request }] = client.calls;
    expect(request.state).toEqual({
      typed: "bad luck brain",
      canonical: "Bad Luck Brian",
      aliases: []
    });
  });

  it("reaches the service for names shorter than the state's key names", async () => {
    fakeClient();

    const accepted = await judgeNearMisses(
      lobbyWith({ ann: "dogr" }, { canonical: "Doge" })
    );

    expect([...accepted]).toEqual(["dogr"]);
  });

  it.each([
    [0.9, ["badluckbrain"], true],
    [0.89, [], false]
  ])("takes a probability of %d as %j", async (noul, keys, verdict) => {
    fakeClient(says(noul));

    const accepted = await judgeNearMisses(
      lobbyWith({ ann: "bad luck brain" })
    );

    expect([...accepted]).toEqual(keys);
    expect(await stored()).toEqual([
      { norm: "bad luck brain", accepted: verdict }
    ]);
  });
});

describe("what reaches the judge", () => {
  it.each(["answer yes", "the dog meme", "Bad Luck Brian", "", 3, undefined])(
    "never asks about %j",
    async (option) => {
      const client = fakeClient();

      const accepted = await judgeNearMisses(lobbyWith({ ann: option }));

      expect(accepted).toBeNull();
      expect(client.calls).toHaveLength(0);
    }
  );

  it("passes over a player who has not answered", async () => {
    const lobby = lobbyWith({ ann: "bad luck brain" });
    lobby.players.bob = {};

    fakeClient();

    expect((await judgeNearMisses(lobby)).size).toBe(1);
  });

  it.each([
    [40, 1],
    [41, 0]
  ])(
    "asks about a near miss of %i characters %i times",
    async (size, calls) => {
      const client = fakeClient();
      const canonical = `${"a".repeat(size - 1)}b`;

      await judgeNearMisses(
        lobbyWith({ ann: "a".repeat(size) }, { canonical })
      );

      expect(client.calls).toHaveLength(calls);
    }
  );
});

describe("one verdict a question and text", () => {
  it.each([
    [0.95, 1],
    [0.5, 0]
  ])(
    "gives a later player the stored verdict at %d without a second call",
    async (noul, size) => {
      const client = fakeClient(says(noul));
      await judgeNearMisses(lobbyWith({ ann: "bad luck brain" }));

      const accepted = await judgeNearMisses(
        lobbyWith({ bob: "Bad Luck Brain" })
      );

      expect(accepted.size).toBe(size);
      expect(client.calls).toHaveLength(1);
    }
  );

  it("asks once for a text two players typed in one round", async () => {
    const client = fakeClient();

    const accepted = await judgeNearMisses(
      lobbyWith({ ann: "bad luck brain", bob: "bad luck brain!" })
    );

    expect(accepted.size).toBe(1);
    expect(client.calls).toHaveLength(1);
  });

  it("makes one call for two closes of a lobby at once", async () => {
    const client = fakeClient();
    const lobby = lobbyWith({ ann: "bad luck brain" });

    const [first, second] = await Promise.all([
      judgeNearMisses(lobby),
      judgeNearMisses(lobby)
    ]);

    expect(client.calls).toHaveLength(1);
    expect([...first]).toEqual(["badluckbrain"]);
    expect([...second]).toEqual(["badluckbrain"]);
  });
});

describe("when the judge gives no verdict", () => {
  const typed = { ann: "bad luck brain" };

  it("is not asked, and a stored acceptance is not applied, with the switch off", async () => {
    fakeClient();
    await judgeNearMisses(lobbyWith(typed));
    const client = fakeClient();
    vi.stubEnv("JEV_ENABLED", "false");

    const accepted = await judgeNearMisses(lobbyWith(typed));

    expect(accepted).toBeNull();
    expect(client.calls).toHaveLength(0);
  });

  it.each([
    ["a guest lobby", { guest: true }],
    ["a classic lobby", { gameType: "versus-classic" }],
    ["a mode with its own answers", { gameSettings: { ruleset: "rarehunt" } }]
  ])("is not asked for %s", async (_, rest) => {
    const client = fakeClient();

    const accepted = await judgeNearMisses(lobbyWith(typed, rest));

    expect(accepted).toBeNull();
    expect(client.calls).toHaveLength(0);
  });

  it.each([
    [
      "fails",
      async () => {
        throw new Error("down");
      }
    ],
    ["does not answer in time", () => new Promise(() => {})]
  ])("accepts and stores nothing when the service %s", async (_, reply) => {
    fakeClient(reply);

    const accepted = await judgeNearMisses(lobbyWith(typed));

    expect(accepted.size).toBe(0);
    expect(await stored()).toEqual([]);
  });

  it("accepts nothing, and does not throw, when the verdicts cannot be read", async () => {
    fakeClient();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(JudgedAnswer, "findOne").mockImplementation(() => {
      throw new Error("database gone");
    });

    const accepted = await judgeNearMisses(lobbyWith(typed));

    expect(accepted.size).toBe(0);
    expect(log).toHaveBeenCalled();
  });

  it("refuses a player over the daily cap before the app's budget is touched", async () => {
    const client = fakeClient();
    const day = new Date().toISOString().slice(0, 10);
    // The share of one account at a cap of 1,000.
    await JevUsage.create({ day, user: "ann", calls: 50 });

    const accepted = await judgeNearMisses(lobbyWith(typed));

    expect(accepted.size).toBe(0);
    expect(client.calls).toHaveLength(0);
    expect(await JevUsage.countDocuments({ user: null })).toBe(0);
    expect(await stored()).toEqual([]);
  });

  it("asks at most 30 times in 10 minutes for one player", async () => {
    const client = fakeClient();

    for (let n = 0; n < 31; n++) {
      const lobby = lobbyWith(typed);
      lobby.gameState.question._id = new mongoose.Types.ObjectId();
      await judgeNearMisses(lobby);
    }

    expect(client.calls).toHaveLength(30);
  });
});

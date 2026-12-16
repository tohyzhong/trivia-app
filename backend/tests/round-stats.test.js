import { afterEach, describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { roundStats } from "../game/roundStats.js";
import { answersOf } from "../game/rules.js";
import { after, fakedRound, stateOf, until } from "./helpers/clockFixtures.js";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("roundStats", () => {
  const knowledge = { correctOption: "Distracted Boyfriend" };

  it("counts a correct, a near miss, a wrong and a missing knowledge answer: answered 3, correct 1", () => {
    const answers = {
      ann: { option: "distracted boyfriend" },
      bob: { option: "distracted boyfreind" },
      cy: { option: "doge" }
    };
    expect(
      roundStats(
        answersOf(["ann", "bob", "cy", "di"], answers),
        knowledge,
        "knowledge"
      )
    ).toEqual({
      answered: 3,
      correct: 1,
      picks: {}
    });
  });

  it("counts one pick per chosen classic option", () => {
    const answers = {
      ann: { option: 4 },
      bob: { option: 4 },
      cy: { option: 2 }
    };
    expect(
      roundStats(
        answersOf(["ann", "bob", "cy", "di"], answers),
        { correctOption: 2 },
        "classic"
      )
    ).toEqual({ answered: 3, correct: 1, picks: { 2: 1, 4: 2 } });
  });

  it("ignores the answer of someone who is not on the roster", () => {
    expect(
      roundStats(
        answersOf(["ann"], { ann: { option: 1 }, gone: { option: 1 } }),
        { correctOption: 1 },
        "classic"
      )
    ).toMatchObject({ answered: 1, correct: 1 });
  });
});

// Closes the open round at its close time through the clock's own path and waits for the
// question's statistics to be written.
async function closeRound(lobby, openedAt) {
  vi.setSystemTime(after(openedAt, 60_000));
  await lobby.closeDue();
  await until(async () => (await stateOf(lobby)).phase === "CLOSED");
}

const questionOf = async (lobby, Model) =>
  Model.findById((await stateOf(lobby)).question._id).lean();

describe("play statistics of a closed round", () => {
  it("adds answered +3 and correct +1 to a knowledge question for four players: correct, near miss, wrong, none", async () => {
    const { lobby, openedAt } = await fakedRound({
      members: 4,
      type: "versus-knowledge"
    });
    const [a, b, c] = lobby.players;
    await lobby.submit(a, await lobby.correctOption());
    await lobby.submit(b, `${await lobby.correctOption()}x`);
    await lobby.submit(c, "definitely not it");
    await closeRound(lobby, openedAt);

    await until(
      async () => (await questionOf(lobby, KnowledgeQuestion)).stats?.answered
    );
    const { stats } = await questionOf(lobby, KnowledgeQuestion);
    expect(stats).toMatchObject({ answered: 3, correct: 1 });
    expect(stats.lastShownAt).toEqual(after(openedAt, 60_000));
  });

  it("adds 1 to picks.4 when option 4 is picked in a classic round", async () => {
    const { lobby, openedAt } = await fakedRound();
    await lobby.submit(lobby.players[0], 4);
    await closeRound(lobby, openedAt);

    await until(
      async () => (await questionOf(lobby, ClassicQuestion)).stats?.answered
    );
    const { stats } = await questionOf(lobby, ClassicQuestion);
    expect(stats.picks).toEqual({ 4: 1 });
    expect(stats.answered).toBe(1);
  });

  it("writes the counters once when ten close attempts race for one round", async () => {
    const { lobby, openedAt } = await fakedRound();
    await lobby.submit(lobby.players[0], 1);
    vi.setSystemTime(after(openedAt, 60_000));
    await Promise.all(Array.from({ length: 10 }, () => lobby.closeDue()));
    vi.useRealTimers();
    await until(
      async () => (await questionOf(lobby, ClassicQuestion)).stats?.answered
    );
    // Gives a second, wrong write the chance to land before the count is read.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect((await questionOf(lobby, ClassicQuestion)).stats.answered).toBe(1);
  });

  it("leaves the round closed and revealed when the statistics write throws, and logs it once", async () => {
    const failure = new Error("stats write refused");
    vi.spyOn(ClassicQuestion, "updateOne").mockRejectedValue(failure);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { lobby, openedAt } = await fakedRound();
    await lobby.submit(lobby.players[0], 1);
    await closeRound(lobby, openedAt);

    await until(() => logged.mock.calls.length > 0);
    expect(logged.mock.calls.filter(([, e]) => e === failure)).toHaveLength(1);
    const state = await stateOf(lobby);
    expect(state.phase).toBe("CLOSED");
    const reveal = socketFake.emitted.findLast(
      ({ event }) => event === "updateState"
    );
    expect(reveal.payload.gameState.question.correctOption).toBe(
      state.question.correctOption
    );
  });

  it("puts stats on no socket frame, and shows them in the admin question list", async () => {
    const { lobby, openedAt } = await fakedRound();
    await lobby.submit(lobby.players[0], 1);
    await closeRound(lobby, openedAt);
    await until(
      async () => (await questionOf(lobby, ClassicQuestion)).stats?.answered
    );

    expect(socketFake.emitted.length).toBeGreaterThan(0);
    expect(JSON.stringify(socketFake.emitted)).not.toContain('"stats"');

    vi.useRealTimers();
    const { question } = await stateOf(lobby);
    const listed = await request
      .get(
        `/api/questions/search-classic?searchQuery=${encodeURIComponent(question.question)}`
      )
      .set("Cookie", fixtures.admin.cookie);
    expect(
      listed.body.find(({ _id }) => _id === String(question._id)).stats.answered
    ).toBe(1);
  });

  it("still closes and schedules the next round when the round has no question", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { lobby, openedAt } = await fakedRound();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question": null } }
    );
    await closeRound(lobby, openedAt);

    // The next round opens when the intermission ends only if the close armed its timer.
    await vi.advanceTimersByTimeAsync(10_000);
    await until(async () => (await stateOf(lobby)).round === 2);
    expect(logged).toHaveBeenCalledWith(
      "Question statistics failed",
      expect.any(TypeError)
    );
  });

  it("counts each player of a co-op round: one right, one wrong", async () => {
    const { lobby, openedAt } = await fakedRound({ type: "coop-classic" });
    const right = await lobby.correctOption();
    const wrong = right === 4 ? 1 : 4;
    await lobby.submit(lobby.players[0], right);
    await lobby.submit(lobby.players[1], wrong);
    await closeRound(lobby, openedAt);

    await until(
      async () => (await questionOf(lobby, ClassicQuestion)).stats?.answered
    );
    const { stats } = await questionOf(lobby, ClassicQuestion);
    expect(stats).toMatchObject({ answered: 2, correct: 1 });
    expect(stats.picks).toEqual({ [right]: 1, [wrong]: 1 });
  });

  it("counts a round that closes early because everyone locked in", async () => {
    const { lobby } = await fakedRound();
    const right = await lobby.correctOption();
    for (const player of lobby.players) await lobby.submit(player, right);
    await lobby.lockAll();
    expect((await stateOf(lobby)).phase).toBe("CLOSED");

    await until(
      async () => (await questionOf(lobby, ClassicQuestion)).stats?.answered
    );
    const { stats } = await questionOf(lobby, ClassicQuestion);
    expect(stats).toMatchObject({ answered: 2, correct: 2 });
    expect(stats.picks).toEqual({ [right]: 2 });
  });
});

import { describe, expect, it } from "vitest";
import {
  addQuestions,
  createLives,
  next,
  playRound,
  playRounds,
  statesOf
} from "./helpers/livesMatch.js";
import { give, stockOf, use } from "./helpers/powerups.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { publicGameState } from "../game/publicState.js";
import { profileOf } from "./helpers/finishedMatch.js";

const each = (states, field) => states.map((state) => state[field]);

describe("the start of a Last Meme Standing match", () => {
  it.each([
    [{ lives: 2 }, 2],
    [{}, 3]
  ])("with %o gives every player %i lives", async (settings, lives) => {
    const lobby = await createLives(settings);

    await lobby.start();

    expect(each(await statesOf(lobby), "lives")).toEqual([lives, lives, lives]);
  });
});

// Three players with two lives each, A hosting; null is no answer.
const MATCH_1 = [
  [true, false, false],
  [true, true, false],
  [false, false, null],
  [false, true, null]
];

describe("the rounds of a Last Meme Standing match", () => {
  it("takes lives round by round and puts a player with none out", async () => {
    const lobby = await createLives({ lives: 2 });
    await lobby.start();

    const lives = [];
    for (const rights of MATCH_1) {
      await playRounds(lobby, [rights]);
      lives.push(each(await statesOf(lobby), "lives"));
    }

    expect(lives).toEqual([
      [2, 1, 1],
      [2, 1, 0],
      [2, 1, 0],
      [1, 1, 0]
    ]);
    const [, , c] = await statesOf(lobby);
    expect(c).toMatchObject({ out: true, outRound: 2 });
    expect(Object.keys(c.answerHistory)).toEqual(["1", "2"]);
  });

  it("takes nobody's life when every player is wrong", async () => {
    const lobby = await createLives({ lives: 1 });
    await lobby.start();

    await playRound(lobby, [false, false, null]);

    expect(each(await statesOf(lobby), "lives")).toEqual([1, 1, 1]);
  });
});

const phaseOf = async (lobby) => (await lobby.document()).gameState.phase;

describe("the end of a Last Meme Standing match", () => {
  it("comes when one player is left, before the questions run out", async () => {
    const lobby = await createLives({ lives: 2 });
    await lobby.start();
    await playRounds(lobby, MATCH_1);

    await playRound(lobby, [true, false, null]);
    await next(lobby);

    expect(await phaseOf(lobby)).toBe("LOBBY");
    const records = await Promise.all(
      lobby.players.map(async (player) => {
        const { matchHistory } = await profileOf(player);
        return [matchHistory[0].state, matchHistory[0].totalPlayed];
      })
    );
    expect(records).toEqual([
      ["1st", 5],
      ["2nd", 5],
      ["3rd", 2]
    ]);
  });
});

// Two players with three lives: each loses one in three questions, so both are still in.
const MATCH_2 = [
  [true, false],
  [false, true],
  [true, true]
];

async function intoSuddenDeath(extra = 5) {
  const lobby = await createLives({ numQuestions: 3 }, 2);
  await addQuestions(extra);
  await lobby.start();
  await playRounds(lobby, MATCH_2);
  return lobby;
}

const gameOf = async (lobby) => (await lobby.document()).gameState;

describe("sudden death", () => {
  it("asks a question the match has not used, outside the counted rounds", async () => {
    const lobby = await intoSuddenDeath();

    const game = await gameOf(lobby);

    expect(game).toMatchObject({
      phase: "OPEN",
      round: 4,
      suddenDeath: true
    });
    const ids = game.questionIds.map(String);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    expect(String(game.question._id)).toBe(ids[3]);
  });

  it("puts out whoever is not right and changes no score or counted mark", async () => {
    const lobby = await intoSuddenDeath();
    const before = await statesOf(lobby);

    await playRound(lobby, [true, false]);

    const after = await statesOf(lobby);
    expect(after[1]).toMatchObject({ out: true, outRound: 4 });
    expect(after[0].out).toBeUndefined();
    for (const [i, state] of after.entries()) {
      expect(state.score).toBe(before[i].score);
      expect(state.answerHistory).toEqual(before[i].answerHistory);
    }
    expect(each(after, "suddenHistory")).toEqual([
      { 4: "correct" },
      { 4: "wrong" }
    ]);
    await next(lobby);
    expect(await phaseOf(lobby)).toBe("LOBBY");
  });

  it("stops after five questions that separate nobody", async () => {
    const lobby = await intoSuddenDeath();

    for (const rights of [
      [true, true],
      [false, false],
      [true, true],
      [false, false]
    ]) {
      await playRounds(lobby, [rights]);
      expect(await phaseOf(lobby)).toBe("OPEN");
    }
    await playRounds(lobby, [[true, true]]);

    expect(await phaseOf(lobby)).toBe("LOBBY");
  });

  it("ends the match when no unused question is left", async () => {
    const lobby = await intoSuddenDeath(0);

    expect(await phaseOf(lobby)).toBe("LOBBY");
  });
});

// Round 2 of a three-player match in which the third player went out on question 1.
async function withOnePlayerOut() {
  const lobby = await createLives({ lives: 1 });
  await lobby.start();
  await playRounds(lobby, [[true, true, false]]);
  return lobby;
}

const OUT = { message: "You are out of this match." };

describe("power-ups in sudden death", () => {
  const stocked = async () => {
    const lobby = await intoSuddenDeath();
    await give(lobby.host, { addTimes: 1, doublePoints: 1, hintBoosts: 1 });
    return lobby;
  };

  it("refuses Double Points, which could double nothing, and takes none", async () => {
    const lobby = await stocked();

    const res = await use(lobby, lobby.host, "Double Points");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      message: "Double Points cannot be used in sudden death."
    });
    expect((await stockOf(lobby.host)).doublePoints).toBe(1);
    const [host] = await statesOf(lobby);
    expect(host.powerups["Double Points"]).toBe(false);
  });

  it.each(["Add Time", "Hint Boost"])("allows %s", async (name) => {
    const lobby = await stocked();

    expect((await use(lobby, lobby.host, name)).status).toBe(200);
  });
});

describe("a player who is out", () => {
  it("has an answer refused", async () => {
    const lobby = await withOnePlayerOut();
    const [, , c] = lobby.players;

    const res = await lobby.submit(c, await lobby.correctOption());

    expect(res.status).toBe(409);
    expect(res.body).toEqual(OUT);
    expect((await gameOf(lobby)).answers).toEqual({});
  });

  it("is not waited for when the round or the break can end early", async () => {
    const lobby = await withOnePlayerOut();
    const [a, b] = lobby.players;

    await lobby.answerAndLock(a);
    await lobby.answerAndLock(b);
    expect(await phaseOf(lobby)).toBe("CLOSED");

    await lobby.advance(a);
    await lobby.advance(b);
    expect(await gameOf(lobby)).toMatchObject({ phase: "OPEN", round: 3 });
  });

  it.each(["Add Time", "Double Points", "Hint Boost"])(
    "cannot use %s, and nothing is taken",
    async (name) => {
      const lobby = await withOnePlayerOut();
      const [, , c] = lobby.players;
      await give(c, { addTimes: 1, doublePoints: 1, hintBoosts: 1 });
      const { closeAt } = await gameOf(lobby);

      const res = await use(lobby, c, name);

      expect(res.status).toBe(409);
      expect(res.body).toEqual(OUT);
      expect(await stockOf(c)).toEqual({
        addTimes: 1,
        doublePoints: 1,
        hintBoosts: 1
      });
      expect((await gameOf(lobby)).closeAt).toEqual(closeAt);
    }
  );

  it.each(["Add Time", "Double Points", "Hint Boost"])(
    "leaves %s to the players still in",
    async (name) => {
      const lobby = await withOnePlayerOut();
      const [a] = lobby.players;
      await give(a, { addTimes: 1, doublePoints: 1, hintBoosts: 1 });

      expect((await use(lobby, a, name)).status).toBe(200);
    }
  );
});

describe("a player who leaves a Last Meme Standing match", () => {
  it("is out, having gone out half a question before the open one", async () => {
    const lobby = await createLives();
    await lobby.start();

    await lobby.leave(lobby.players[2]);

    const [a, , c] = await statesOf(lobby);
    expect(c).toMatchObject({
      absent: true,
      out: true,
      quit: true,
      outRound: 0.5
    });
    expect(a.out).toBeUndefined();
  });

  it("goes out half a question before question 3 when they leave while it is open", async () => {
    const lobby = await createLives();
    await lobby.start();
    await playRounds(lobby, [
      [true, false, false],
      [true, true, false]
    ]);

    await lobby.leave(lobby.players[2]);

    const [, , c] = await statesOf(lobby);
    expect(c).toMatchObject({ quit: true, outRound: 2.5 });
  });

  it("goes out on the question that just closed when they leave in the intermission", async () => {
    const lobby = await createLives();
    await lobby.start();
    await playRound(lobby, [true, false, false]);

    await lobby.leave(lobby.players[2]);

    const [, , c] = await statesOf(lobby);
    expect(c).toMatchObject({ quit: true, outRound: 1 });
  });

  it("keeps the question they went out on when they were out already", async () => {
    const lobby = await withOnePlayerOut();

    await lobby.leave(lobby.players[2]);

    const [, , c] = await statesOf(lobby);
    expect(c).toMatchObject({ absent: true, out: true, outRound: 1 });
    expect(c.quit).toBeUndefined();
  });

  it("ends the match at the next round boundary when one other is left", async () => {
    const lobby = await createLives({}, 2);
    await lobby.start();

    await lobby.leave(lobby.players[1]);
    expect(await phaseOf(lobby)).toBe("OPEN");
    await lobby.answerAndLock(lobby.players[0]);
    await next(lobby);

    expect(await phaseOf(lobby)).toBe("LOBBY");
  });

  it("puts nobody out in the other rules", async () => {
    const lobby = await createLobby({ members: 3 });
    await lobby.start();

    await lobby.leave(lobby.players[2]);

    const [, , c] = await statesOf(lobby);
    expect(c.absent).toBe(true);
    expect(c.out).toBeUndefined();
  });
});

describe("what a Last Meme Standing match sends its players", () => {
  it("shows the lives and who is out, and that it is sudden death", async () => {
    const lobby = await intoSuddenDeath();
    await playRounds(lobby, [[true, true]]);

    const sent = publicGameState(await lobby.document());

    expect(sent.suddenDeath).toBe(true);
    const [a] = lobby.players;
    expect(sent.playerStates[a.username]).toMatchObject({ lives: 2 });
    expect(sent.playerStates[a.username].suddenHistory).toEqual({
      4: "correct"
    });
  });

  it("marks a player who is out", async () => {
    const lobby = await withOnePlayerOut();

    const sent = publicGameState(await lobby.document());

    const [, , c] = lobby.players;
    expect(sent.playerStates[c.username]).toMatchObject({
      lives: 0,
      out: true
    });
  });
});

describe("a player who leaves during an open question", () => {
  it("places below a player put out when that question closes, whatever their points", async () => {
    const lobby = await createLives({ lives: 2 });
    await lobby.start();
    // Round 1: B loses a life and C, who has points, does not.
    await playRounds(lobby, [[true, false, true]]);

    await lobby.leave(lobby.players[2]);
    await playRound(lobby, [true, false, null]);
    await next(lobby);

    const states = await Promise.all(
      lobby.players.map(async (player) => {
        const { matchHistory } = await profileOf(player);
        return matchHistory[0].state;
      })
    );
    expect(states).toEqual(["1st", "2nd", "3rd"]);
  });
});

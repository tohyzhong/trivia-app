import { afterEach, describe, expect, it, vi } from "vitest";
import { concurrently } from "./helpers/concurrently.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

const stateOf = async (lobby) => (await lobby.document()).gameState;
const wrongOption = async (lobby) => ((await lobby.correctOption()) % 4) + 1;
// The updateState frames that show a revealed round: one per close.
const revealFrames = () =>
  socketFake.emitted.filter(
    ({ event, payload }) =>
      event === "updateState" && payload.gameState.answerRevealed === true
  );

describe("locking in", () => {
  it("closes a solo round at once", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;

    const { answered, locked } = await lobby.answerAndLock(player);

    expect(answered.status).toBe(200);
    expect(locked.status).toBe(200);
    expect(await stateOf(lobby)).toMatchObject({
      phase: "CLOSED",
      answerRevealed: true
    });
  });

  it("is what closes a round: the last answer alone leaves it open", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    for (const player of lobby.players) {
      await lobby.submit(player, await lobby.correctOption());
    }

    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });

  it("closes with each player's last answer once everyone is locked in", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a, b] = lobby.players;
    const correct = await lobby.correctOption();

    await lobby.submit(a, await wrongOption(lobby));
    expect((await lobby.lock(a)).status).toBe(200);
    expect((await lobby.lock(a, { locked: false })).status).toBe(200);
    await lobby.submit(a, correct);
    await lobby.lock(a);
    expect((await stateOf(lobby)).phase).toBe("OPEN");
    await lobby.submit(b, await wrongOption(lobby));
    await lobby.lock(b);

    const { playerStates } = await stateOf(lobby);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    expect(playerStates[a.username].score).toBeGreaterThan(0);
    expect(playerStates[b.username].score).toBe(0);
  });

  it("counts every player of a co-op team", async () => {
    const lobby = await createLobby({ type: "coop-classic", members: 2 });
    await lobby.start();
    const [a, b] = lobby.players;

    await lobby.answerAndLock(a);
    expect((await stateOf(lobby)).phase).toBe("OPEN");
    await lobby.answerAndLock(b);

    expect((await stateOf(lobby)).phase).toBe("CLOSED");
  });

  it("works in a knowledge lobby", async () => {
    const lobby = await createLobby({ type: "solo-knowledge", members: 1 });
    await lobby.start();

    await lobby.answerAndLock(lobby.players[0]);

    expect((await stateOf(lobby)).phase).toBe("CLOSED");
  });

  it("does not wait for a player who has left", async () => {
    const lobby = await createLobby({ members: 3 });
    await lobby.start();
    const [a, b, c] = lobby.players;
    await lobby.answerAndLock(a);
    await lobby.answerAndLock(b);
    expect((await stateOf(lobby)).phase).toBe("OPEN");

    expect((await lobby.leave(c)).status).toBe(200);

    expect((await stateOf(lobby)).phase).toBe("CLOSED");
  });

  it("closes when the only player not yet locked in is the one who leaves, and not before", async () => {
    const lobby = await createLobby({ members: 3 });
    await lobby.start();
    const [a, b, c] = lobby.players;
    await lobby.answerAndLock(a);

    expect((await lobby.leave(c)).status).toBe(200);
    expect((await stateOf(lobby)).phase).toBe("OPEN");
    await lobby.answerAndLock(b);

    expect((await stateOf(lobby)).phase).toBe("CLOSED");
  });
});

describe("a lock request that cannot be taken", () => {
  it("answers 409 without an answer, and keeps the round open", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();

    const res = await lobby.lock(lobby.players[0]);

    expect(res.status).toBe(409);
    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });

  it("answers 409 for another round than the open one", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.submit(player, 1);

    expect((await lobby.lock(player, { round: 2 })).status).toBe(409);
    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });

  it("answers 404 for someone outside the lobby", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();

    const res = await request
      .post(`/api/lobby/lock/${lobby.lobbyId}`)
      .set("Cookie", fixtures.basic.cookie)
      .send({ round: 1, locked: true });

    expect(res.status).toBe(404);
  });

  it("answers 409 in a lobby that has not started", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });

    expect((await lobby.lock(lobby.players[0], { round: 1 })).status).toBe(409);
  });

  it("answers 409 after the round's time is up", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a] = lobby.players;
    await lobby.submit(a, 1);
    await lobby.openedSecondsAgo(61);

    expect((await lobby.lock(a)).status).toBe(409);
  });

  it.each([
    ["no round", { locked: true }],
    ["a missing flag", { round: 1 }],
    ["a flag that is not a boolean", { round: 1, locked: "yes" }],
    ["an extra field", { round: 1, locked: true, user: "x" }]
  ])("is refused with 400 for %s", async (_name, body) => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();

    const res = await request
      .post(`/api/lobby/lock/${lobby.lobbyId}`)
      .set("Cookie", lobby.players[0].cookie)
      .send(body);

    expect(res.status).toBe(400);
  });
});

describe("an answer that is locked", () => {
  it("cannot be changed until it is unlocked", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a] = lobby.players;
    const correct = await lobby.correctOption();
    await lobby.submit(a, correct);
    await lobby.lock(a);

    const locked = await lobby.submit(a, await wrongOption(lobby));
    expect(locked.status).toBe(409);
    expect((await stateOf(lobby)).answers[a.username].option).toBe(correct);

    await lobby.lock(a, { locked: false });
    const open = await lobby.submit(a, await wrongOption(lobby));
    expect(open.status).toBe(200);
  });

  it("shows everyone only how many have locked in, and the caller whether they have", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a, b] = lobby.players;
    await lobby.submit(a, 1);

    const res = await lobby.lock(a);

    expect(res.body.ownSelection).toMatchObject({ option: 1, locked: true });
    const { gameState } = socketFake.emitted
      .filter(({ event }) => event === "updateState")
      .at(-1).payload;
    expect(gameState.lockedCount).toBe(1);
    for (const player of [a, b]) {
      expect(gameState.playerStates[player.username]).not.toHaveProperty(
        "locked"
      );
    }
    expect(JSON.stringify(gameState)).not.toContain('"option"');
  });

  it("is refused with the round's own answer once the round is over, not the unlock hint", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [a] = lobby.players;
    await lobby.submit(a, 1);
    await lobby.lock(a);
    await lobby.openedSecondsAgo(61);

    const late = await lobby.submit(a, 2);

    expect(late.status).toBe(409);
    expect(late.body.message).toBe("Time is up.");
    // The late request also caught the clock up.
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    const closed = await lobby.submit(a, 3);
    expect(closed.body.message).toBe("The round is over.");
  });

  it("is open again in the next round", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.answerAndLock(player);

    await lobby.advance(player);

    const state = await stateOf(lobby);
    expect(state).toMatchObject({ phase: "OPEN", round: 2 });
    expect(state.locked).toEqual({});
  });
});

describe("two requests at the same instant", () => {
  it("close the round once when the last two players lock in together", async () => {
    const lobby = await createLobby({ members: 3 });
    await lobby.start();
    const [a, b, c] = lobby.players;
    await lobby.answerAndLock(a);
    await lobby.submit(b, await lobby.correctOption());
    await lobby.submit(c, await lobby.correctOption());
    socketFake.reset();

    const results = await concurrently(2, (i) => lobby.lock([b, c][i]));

    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
    expect(revealFrames()).toHaveLength(1);
  });

  it("never lose an answer when a player locks and answers together", async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const lobby = await createLobby({ members: 2 });
      await lobby.start();
      const [a] = lobby.players;
      const first = await lobby.correctOption();
      const second = await wrongOption(lobby);
      await lobby.submit(a, first);

      const [locked, submitted] = await Promise.all([
        lobby.lock(a),
        lobby.submit(a, second)
      ]);

      const state = await stateOf(lobby);
      expect(locked.status).toBe(200);
      expect(state.locked[a.username]).toBe(true);
      expect(state.answers[a.username].option).toBe(
        submitted.status === 200 ? second : first
      );
    }
  });

  it("leave a round open when an unlock lands as the last player locks in", async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const lobby = await createLobby({ members: 2 });
      await lobby.start();
      const [a, b] = lobby.players;
      await lobby.answerAndLock(a);
      await lobby.submit(b, await lobby.correctOption());

      const [unlocked, locked] = await Promise.all([
        lobby.lock(a, { locked: false }),
        lobby.lock(b)
      ]);

      const state = await stateOf(lobby);
      if (unlocked.status === 200) {
        // The unlock was accepted, so the round cannot have closed on the old lock.
        expect(state.phase).toBe("OPEN");
        expect(state.locked[a.username]).toBe(false);
      } else {
        expect(state.phase).toBe("CLOSED");
      }
      expect(locked.status).toBe(200);
    }
  });
});

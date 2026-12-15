import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { MAX_ATTEMPTS } from "../game/clock.js";
import {
  canFinishEarly,
  finishEarly,
  tryFinishEarly
} from "../game/earlyFinish.js";
import { settings, stateOf } from "./helpers/clockFixtures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

afterEach(() => {
  vi.restoreAllMocks();
});

const lobbyOf = (gameState, names = ["ann", "bob"]) => ({
  players: Object.fromEntries(names.map((name) => [name, {}])),
  gameState
});

describe("when a lobby may finish early", () => {
  it("closes an open round only when every player present has locked in", () => {
    const open = { phase: "OPEN" };

    expect(
      canFinishEarly(lobbyOf({ ...open, locked: { ann: true, bob: true } }))
    ).toBe(true);
    expect(canFinishEarly(lobbyOf({ ...open, locked: { ann: true } }))).toBe(
      false
    );
    expect(
      canFinishEarly(lobbyOf({ ...open, locked: { ann: true, bob: false } }))
    ).toBe(false);
  });

  it("moves a revealed round on only when every player present is ready", () => {
    const closed = { phase: "CLOSED" };
    const ready = (...names) =>
      Object.fromEntries(names.map((name) => [name, { ready: true }]));

    expect(
      canFinishEarly(lobbyOf({ ...closed, playerStates: ready("ann", "bob") }))
    ).toBe(true);
    expect(
      canFinishEarly(lobbyOf({ ...closed, playerStates: ready("ann") }))
    ).toBe(false);
  });

  it("never moves a lobby without players", () => {
    expect(canFinishEarly(lobbyOf({ phase: "OPEN", locked: {} }, []))).toBe(
      false
    );
    expect(
      canFinishEarly(lobbyOf({ phase: "CLOSED", playerStates: {} }, []))
    ).toBe(false);
  });

  it("takes no early move in a waiting lobby, whatever its marks say", () => {
    const marks = {
      locked: { ann: true, bob: true },
      playerStates: { ann: { ready: true }, bob: { ready: true } }
    };

    expect(canFinishEarly(lobbyOf({ phase: "LOBBY", ...marks }))).toBe(false);
  });

  it("does not read a ready mark in an open round, or a lock in a revealed one", () => {
    const ready = { ann: { ready: true }, bob: { ready: true } };
    const locked = { ann: true, bob: true };

    expect(
      canFinishEarly(
        lobbyOf({ phase: "OPEN", locked: {}, playerStates: ready })
      )
    ).toBe(false);
    expect(canFinishEarly(lobbyOf({ phase: "CLOSED", locked }))).toBe(false);
  });

  it("answers no for a lobby whose marks are not stored yet", () => {
    expect(canFinishEarly(lobbyOf({ phase: "OPEN" }))).toBe(false);
    expect(canFinishEarly(lobbyOf({ phase: "CLOSED" }))).toBe(false);
    expect(canFinishEarly(lobbyOf({ phase: "CLOSED", playerStates: {} }))).toBe(
      false
    );
  });
});

// A lobby in the open round with every player locked in, so closing it is the early move.
async function lockedRound(options = {}) {
  const lobby = await createLobby({ members: 2, settings, ...options });
  await lobby.start();
  const locked = Object.fromEntries(
    lobby.players.map((p) => [p.username, true])
  );
  await Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    { $set: { "gameState.locked": locked } }
  );
  return { lobby, locked, document: await lobby.document() };
}

// Makes the next `losses` writes of a move lose the race, whatever the lobby holds, and lets the
// ones after them through.
function loseWrites(losses, beforeLoss = async () => {}) {
  const real = Lobby.findOneAndUpdate.bind(Lobby);
  let calls = 0;
  const spy = vi
    .spyOn(Lobby, "findOneAndUpdate")
    .mockImplementation((...args) => {
      calls++;
      if (calls > losses) return real(...args);
      return {
        lean: async () => {
          await beforeLoss();
          return null;
        }
      };
    });
  return spy;
}

describe("making the early move", () => {
  it("tries a lost move again, up to the attempt limit, and returns the moved lobby", async () => {
    const { lobby, document } = await lockedRound();
    const spy = loseWrites(MAX_ATTEMPTS - 1);

    const moved = await finishEarly(document);

    expect(moved.gameState.phase).toBe("CLOSED");
    expect(spy).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
  });

  it("gives up with nothing moved after the attempt limit", async () => {
    const { lobby, document } = await lockedRound();
    const spy = loseWrites(Infinity);

    expect(await finishEarly(document)).toBeNull();
    expect(spy).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });

  it("reads the lobby it is moving again, not another one", async () => {
    await createLobby({ members: 1 });
    const { document } = await lockedRound();
    loseWrites(1);

    const moved = await finishEarly(document);

    expect(moved?.lobbyId).toBe(document.lobbyId);
    expect(moved.gameState.phase).toBe("CLOSED");
  });

  it("leaves the move to the request that already moved the lobby to another phase", async () => {
    const { lobby, document } = await lockedRound();
    const ready = Object.fromEntries(
      lobby.players.map((p) => [
        `gameState.playerStates.${p.username}.ready`,
        true
      ])
    );
    // Another request closed the round and everyone is ready already: this one must not open the next.
    loseWrites(1, () =>
      Lobby.collection.updateOne(
        { lobbyId: lobby.lobbyId },
        {
          $set: {
            ...ready,
            "gameState.phase": "CLOSED",
            "gameState.intermissionEnd": new Date(Date.now() + 60_000)
          }
        }
      )
    );

    expect(await finishEarly(document)).toBeNull();
    expect(await stateOf(lobby)).toMatchObject({ phase: "CLOSED", round: 1 });
  });

  it("leaves the move to the request that already moved the lobby to another round", async () => {
    const { lobby, locked, document } = await lockedRound();
    // The lobby is open again in round 2 with everyone locked in: closing that round is not this request's move.
    loseWrites(1, () =>
      Lobby.collection.updateOne(
        { lobbyId: lobby.lobbyId },
        { $set: { "gameState.round": 2, "gameState.locked": locked } }
      )
    );

    expect(await finishEarly(document)).toBeNull();
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
  });

  it("returns nothing when the lobby is gone after a lost move", async () => {
    const { lobby, document } = await lockedRound();
    loseWrites(1, () => Lobby.collection.deleteOne({ lobbyId: lobby.lobbyId }));

    await expect(finishEarly(document)).resolves.toBeNull();
  });
});

describe("a move that fails", () => {
  it("is logged and gives nothing, so the caller's request still succeeds", async () => {
    const lobby = await createLobby({
      type: "coop-classic",
      members: 2,
      settings
    });
    await lobby.start();
    // A co-op round whose question is gone cannot be scored, so closing it throws.
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $set: {
          "gameState.question": null,
          "gameState.locked": Object.fromEntries(
            lobby.players.map((p) => [p.username, true])
          )
        }
      }
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await tryFinishEarly(await lobby.document())).toBeNull();
    expect(console.error).toHaveBeenCalledWith(
      "Early move failed",
      expect.any(TypeError)
    );
  });
});

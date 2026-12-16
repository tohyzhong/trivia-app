import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { tick } from "../game/clock.js";
import { fakedRound, stateOf } from "./helpers/clockFixtures.js";
import { writeLobby } from "../game/transition.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { interleave } from "./helpers/interleave.js";
import {
  afterFirstProfileWrite,
  give,
  setTime,
  stockOf,
  use
} from "./helpers/powerups.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function answeredRound() {
  const { lobby, openedAt } = await fakedRound({ members: 2 });
  const [player, rival] = lobby.players;
  const option = await lobby.correctOption();
  setTime(openedAt, 6);
  await lobby.submit(player, option);
  return { lobby, openedAt, player, rival, option };
}

// 100 * exp(-0.8 * (6 - 3) / (30 - 3)) = 91.49, so 91 for an answer at 6 s of a 30 s round.
const AT_SIX_SECONDS = 91;

describe("a power-up and the close of the round", () => {
  it("never doubles the points of a player with no stock whose use meets the close", async () => {
    const { lobby, player } = await answeredRound();
    await give(player, {});
    const { closeAt } = await stateOf(lobby);
    afterFirstProfileWrite(() => tick(lobby.lobbyId, closeAt));

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(400);
    const { playerStates, phase } = await stateOf(lobby);
    expect(phase).toBe("CLOSED");
    expect(playerStates[player.username].correctScore).toBe(AT_SIX_SECONDS);
  });

  it("scores a use that lands between the close's read and its write, and keeps the charge", async () => {
    const { lobby, player } = await answeredRound();
    await give(player, { doublePoints: 1 });
    const { closeAt } = await stateOf(lobby);
    interleave("findOne", {
      matches: ({ lobbyId }) => lobbyId === lobby.lobbyId,
      after: true,
      during: async () => {
        expect((await use(lobby, player, "Double Points")).status).toBe(200);
      }
    });

    await tick(lobby.lobbyId, closeAt);

    const { playerStates, phase } = await stateOf(lobby);
    expect(phase).toBe("CLOSED");
    expect(playerStates[player.username].correctScore).toBe(2 * AT_SIX_SECONDS);
    expect((await stockOf(player)).doublePoints).toBe(0);
  });

  it("refunds a use whose round closed after it was paid for", async () => {
    const { lobby, player } = await answeredRound();
    await give(player, { doublePoints: 1 });
    const { closeAt } = await stateOf(lobby);
    afterFirstProfileWrite(() => tick(lobby.lobbyId, closeAt));

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(409);
    expect((await stockOf(player)).doublePoints).toBe(1);
    const { playerStates } = await stateOf(lobby);
    expect(playerStates[player.username].correctScore).toBe(AT_SIX_SECONDS);
  });

  it("answers 200 to a paid and applied use whose chat message cannot be stored", async () => {
    const { lobby, player } = await answeredRound();
    await give(player, { doublePoints: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const real = Lobby.findOneAndUpdate.bind(Lobby);
    let calls = 0;
    vi.spyOn(Lobby, "findOneAndUpdate").mockImplementation((...args) => {
      if (++calls === 2) throw new Error("chat write failed");
      return real(...args);
    });

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(200);
    expect((await stockOf(player)).doublePoints).toBe(0);
    const { playerStates } = await stateOf(lobby);
    expect(playerStates[player.username].powerups["Double Points"]).toBe(true);
    expect(console.error).toHaveBeenCalled();
  });
});

// The first lobby write of the use throws; `commits` says whether it reached the database first, as a
// write whose acknowledgement is lost does, and `beforeThrow` runs just before the error.
function failFirstLobbyWrite({ commits, beforeThrow }) {
  const real = Lobby.findOneAndUpdate.bind(Lobby);
  const failure = { thrown: false };
  vi.spyOn(Lobby, "findOneAndUpdate").mockImplementationOnce((...args) => ({
    lean: async () => {
      if (commits) await real(...args).lean();
      await beforeThrow?.();
      failure.thrown = true;
      throw new Error("acknowledgement lost");
    }
  }));
  return failure;
}

describe("a power-up whose lobby write throws", () => {
  // A used power-up is marked true, a used Hint Boost carries its hint.
  const markedUsed = async (lobby, player, name) => {
    const mark = (await stateOf(lobby)).playerStates[player.username].powerups[
      name
    ];
    return mark === true || mark?.length > 0;
  };

  async function openRound(stockField = "doublePoints") {
    // Another lobby stored first: a read that forgets which lobby it is about finds this one.
    await createLobby({ members: 2 });
    const { lobby, player } = await answeredRound();
    await give(player, { [stockField]: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    return { lobby, player };
  }

  it.each([
    ["Double Points", "doublePoints"],
    ["Add Time", "addTimes"],
    ["Hint Boost", "hintBoosts"]
  ])(
    "keeps the charge of %s when the write had reached the database, so the player has the effect and not the item back",
    async (name, stockField) => {
      const { lobby, player } = await openRound(stockField);
      failFirstLobbyWrite({ commits: true });

      const res = await use(lobby, player, name);

      expect(res.status).toBe(500);
      expect(await markedUsed(lobby, player, name)).toBe(true);
      expect((await stockOf(player))[stockField]).toBe(0);
    }
  );

  it.each([[true], [false]])(
    "keeps the charge when the round has moved on before the lobby is read (write committed: %s)",
    async (commits) => {
      const { lobby, player } = await openRound();
      failFirstLobbyWrite({
        commits,
        beforeThrow: () =>
          Lobby.collection.updateOne(
            { lobbyId: lobby.lobbyId },
            { $inc: { "gameState.round": 1 } }
          )
      });

      const res = await use(lobby, player, "Double Points");

      expect(res.status).toBe(500);
      expect((await stockOf(player)).doublePoints).toBe(0);
    }
  );

  it.each([
    ["Double Points", "doublePoints"],
    ["Hint Boost", "hintBoosts"]
  ])(
    "gives the %s back when the write had not reached the database",
    async (name, stockField) => {
      const { lobby, player } = await openRound(stockField);
      failFirstLobbyWrite({ commits: false });

      const res = await use(lobby, player, name);

      expect(res.status).toBe(500);
      expect(await markedUsed(lobby, player, name)).toBe(false);
      expect((await stockOf(player))[stockField]).toBe(1);
    }
  );

  it("keeps the charge and logs when the lobby cannot be read to tell", async () => {
    const { lobby, player } = await openRound();
    const failure = failFirstLobbyWrite({ commits: false });
    const real = Lobby.collection.findOne.bind(Lobby.collection);
    // Reads before the failed write (the route's own) work; the one that follows it does not.
    vi.spyOn(Lobby.collection, "findOne").mockImplementation((...args) =>
      failure.thrown ? Promise.reject(new Error("read failed")) : real(...args)
    );

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(500);
    expect((await stockOf(player)).doublePoints).toBe(0);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("Could not tell whether a power-up was applied"),
      player.username,
      "Double Points",
      lobby.lobbyId,
      expect.any(Error)
    );
  });
});

describe("the early close on the last lock", () => {
  it("still closes the round when another write of the lobby lands just before it", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [first, second] = lobby.players;
    const option = await lobby.correctOption();
    await lobby.submit(first, option);
    await lobby.submit(second, option);
    await lobby.lock(first);
    // A power-up announcement lands between the last lock and the close it triggers.
    interleave("findOneAndUpdate", {
      matches: (filter) =>
        filter.lobbyId === lobby.lobbyId &&
        filter[`gameState.answers.${second.username}`] !== undefined,
      after: true,
      during: () =>
        writeLobby(
          { lobbyId: lobby.lobbyId },
          { $set: { lastActivity: new Date() } }
        )
    });

    const res = await lobby.lock(second);

    expect(res.status).toBe(200);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { stopClock, tick } from "../game/clock.js";
import Lobby from "../models/Lobby.js";
import {
  LIMIT_SECONDS,
  fakedRound,
  stateOf,
  until
} from "./helpers/clockFixtures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  afterFirstProfileWrite,
  give,
  setTime,
  stockOf,
  use
} from "./helpers/powerups.js";
import { createUser } from "./helpers/users.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Another lobby is stored before the one under test: a read that forgets which lobby it is about
// finds that one, which is not in a round.
async function roundBesideAnotherLobby(options) {
  await createLobby({ members: 2 });
  return fakedRound(options);
}

const over = (lobby) =>
  Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    { $inc: { "gameState.round": 1 } }
  );

describe("why a use is refused", () => {
  it("says there is no lobby when no lobby has the id", async () => {
    const res = await use(
      { lobbyId: "no-such-lobby" },
      await createUser(),
      "Double Points"
    );

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Lobby not found." });
  });

  it("says the round is over when it closed after the use was paid for", async () => {
    const { lobby, openedAt } = await roundBesideAnotherLobby();
    const [player] = lobby.players;
    await give(player, { doublePoints: 1 });
    const { closeAt } = await stateOf(lobby);
    afterFirstProfileWrite(() => tick(lobby.lobbyId, closeAt));
    setTime(openedAt, 6);

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("That round is over.");
  });

  it("says the round is over when the next round opened after the use was paid for", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    const [player] = lobby.players;
    await give(player, { doublePoints: 1 });
    afterFirstProfileWrite(() => over(lobby));

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("That round is over.");
    expect((await stockOf(player)).doublePoints).toBe(1);
  });

  it("says the round is over when the lobby is gone", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    const [player] = lobby.players;
    await give(player, { doublePoints: 1 });
    afterFirstProfileWrite(() => Lobby.deleteOne({ lobbyId: lobby.lobbyId }));

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("That round is over.");
  });

  it.each([
    ["Hint Boost", "hintBoosts"],
    ["Double Points", "doublePoints"]
  ])(
    "says time is up for a %s used after the player's own time ran out",
    async (name, stockField) => {
      const { lobby, openedAt } = await roundBesideAnotherLobby();
      const [player] = lobby.players;
      await give(player, { [stockField]: 1 });

      setTime(openedAt, LIMIT_SECONDS + 1);
      const res = await use(lobby, player, name);

      expect(res.status).toBe(409);
      expect(res.body.message).toBe("Time is up.");
      expect((await stockOf(player))[stockField]).toBe(1);
    }
  );

  it("says time is up, not that a rival used it, when a versus rival has used the same power-up", async () => {
    const { lobby, openedAt } = await roundBesideAnotherLobby();
    const [player, rival] = lobby.players;
    await give(player, { doublePoints: 1 });
    await give(rival, { doublePoints: 1 });
    expect((await use(lobby, rival, "Double Points")).status).toBe(200);

    setTime(openedAt, LIMIT_SECONDS + 1);
    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Time is up.");
  });

  it("lets each player of a versus match use their own Double Points", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    for (const player of lobby.players) await give(player, { doublePoints: 1 });

    const first = await use(lobby, lobby.players[0], "Double Points");
    const second = await use(lobby, lobby.players[1], "Double Points");

    expect([first.status, second.status]).toEqual([200, 200]);
  });

  it("names the teammate when a team power-up was already used", async () => {
    const { lobby } = await roundBesideAnotherLobby({ type: "coop-classic" });
    const [first, second] = lobby.players;
    await give(first, { doublePoints: 1 });
    await give(second, { doublePoints: 1 });
    expect((await use(lobby, first, "Double Points")).status).toBe(200);

    const res = await use(lobby, second, "Double Points");

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(
      "One of your teammates already used this powerup."
    );
  });

  it("does not blame a teammate for a Hint Boost, which is the player's own", async () => {
    const { lobby, openedAt } = await roundBesideAnotherLobby({
      type: "coop-classic"
    });
    const [first, second] = lobby.players;
    await give(first, { hintBoosts: 1 });
    await give(second, { hintBoosts: 1 });
    expect((await use(lobby, first, "Hint Boost")).status).toBe(200);

    setTime(openedAt, LIMIT_SECONDS + 1);
    const res = await use(lobby, second, "Hint Boost");

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("Time is up.");
  });

  it("answers 409 and gives the item back when the player left the lobby meanwhile", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    const [, leaver] = lobby.players;
    await give(leaver, { hintBoosts: 1 });
    afterFirstProfileWrite(() =>
      Lobby.collection.updateOne(
        { lobbyId: lobby.lobbyId },
        {
          $unset: {
            [`players.${leaver.username}`]: "",
            [`gameState.playerStates.${leaver.username}`]: ""
          }
        }
      )
    );

    const res = await use(lobby, leaver, "Hint Boost");

    expect(res.status).toBe(409);
    expect((await stockOf(leaver)).hintBoosts).toBe(1);
  });
});

describe("what a successful use answers", () => {
  it("answers with the stock left, the message and no hint for a power-up that is not a hint", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    const [player] = lobby.players;
    await give(player, { doublePoints: 2 });

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      hintBoost: [],
      powerups: { hintBoosts: 0, addTimes: 0, doublePoints: 1 },
      message: "Double Points used successfully."
    });
  });

  it("answers 400 with the reason when there is no stock", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    const [player] = lobby.players;
    await give(player, {});

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Not enough powerups." });
  });
});

describe("the hint of a Hint Boost", () => {
  it("is two wrong options of a classic question", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    const [player] = lobby.players;
    await give(player, { hintBoosts: 1 });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question.correctOption": 2 } }
    );
    // With every draw 0 the wrong options 1, 3, 4 shuffle to 3, 4, 1 (hand-run Fisher-Yates).
    vi.spyOn(Math, "random").mockReturnValue(0);

    const res = await use(lobby, player, "Hint Boost");

    expect(res.body.hintBoost).toEqual([3, 4]);
  });

  it("is the first two characters of a knowledge answer", async () => {
    const lobby = await createLobby({ type: "versus-knowledge", members: 2 });
    await lobby.start();
    const [player] = lobby.players;
    await give(player, { hintBoosts: 1 });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question.correctOption": "Rickroll" } }
    );

    const res = await use(lobby, player, "Hint Boost");

    expect(res.body.hintBoost).toBe("Ri");
  });
});

describe("Add Time and the round's timer", () => {
  it("closes the round at the moved close even when the lobby had no timer", async () => {
    const { lobby, openedAt } = await roundBesideAnotherLobby();
    const [buyer] = lobby.players;
    await give(buyer, { addTimes: 1 });
    stopClock();

    setTime(openedAt, 29);
    expect((await use(lobby, buyer, "Add Time")).status).toBe(200);
    // The close moved from 30.5 s to 35.5 s: 6.5 s after this use.
    await vi.advanceTimersByTimeAsync(6600);

    await until(async () => (await stateOf(lobby)).phase === "CLOSED");
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { fakedRound } from "./helpers/clockFixtures.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { give, use } from "./helpers/powerups.js";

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

describe("why a use is refused", () => {
  it("lets each player of a versus match use their own Double Points", async () => {
    const { lobby } = await roundBesideAnotherLobby();
    for (const player of lobby.players) await give(player, { doublePoints: 1 });

    const first = await use(lobby, lobby.players[0], "Double Points");
    const second = await use(lobby, lobby.players[1], "Double Points");

    expect([first.status, second.status]).toEqual([200, 200]);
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

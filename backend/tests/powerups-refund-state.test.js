import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { fakedRound } from "./helpers/clockFixtures.js";
import { give, stockOf, use } from "./helpers/powerups.js";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// The first lobby write of the use throws before it reaches the database, and `beforeThrow` runs just
// before the error: the lobby is read for the refund in the state it leaves.
function failFirstLobbyWrite(beforeThrow) {
  vi.spyOn(Lobby, "findOneAndUpdate").mockImplementationOnce(() => ({
    lean: async () => {
      await beforeThrow();
      throw new Error("acknowledgement lost");
    }
  }));
}

describe("the Hint Boost of a use whose lobby write failed, with nothing marked in the lobby", () => {
  async function useAfter(changeLobby) {
    const { lobby } = await fakedRound({ members: 2 });
    const player = lobby.players[0];
    await give(player, { hintBoosts: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    failFirstLobbyWrite(() => changeLobby(lobby, player));

    const res = await use(lobby, player, "Hint Boost");

    return { res, stock: (await stockOf(player)).hintBoosts };
  }

  it("is given back when the player's state holds no power-up marks", async () => {
    const { res, stock } = await useAfter((lobby, player) =>
      Lobby.collection.updateOne(
        { lobbyId: lobby.lobbyId },
        {
          $unset: { [`gameState.playerStates.${player.username}.powerups`]: "" }
        }
      )
    );

    expect(res.status).toBe(500);
    expect(stock).toBe(1);
  });

  it("is given back when the lobby holds no state of any player", async () => {
    const { res, stock } = await useAfter((lobby) =>
      Lobby.collection.updateOne(
        { lobbyId: lobby.lobbyId },
        { $unset: { "gameState.playerStates": "" } }
      )
    );

    expect(res.status).toBe(500);
    expect(stock).toBe(1);
  });
});

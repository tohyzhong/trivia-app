import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const call = (method, lobby, action, player, body) => {
  const req = request[method](`/api/lobby/${action}/${lobby.lobbyId}`).set(
    "Cookie",
    player.cookie
  );
  return body ? req.send(body) : req;
};

const longAgo = (lobby) =>
  Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    { $set: { "gameState.lastUpdate": new Date(Date.now() - 3600 * 1000) } }
  );

describe("a lobby that is not in a match", () => {
  it("refuses to reveal an answer and starts the next match unrevealed", async () => {
    const lobby = await createLobby({ members: 2 });
    await longAgo(lobby);

    const reveal = await call("get", lobby, "revealanswer", lobby.players[1]);

    expect(reveal.status).toBe(409);
    expect((await lobby.document()).gameState.answerRevealed).toBe(false);
  });

  it("clears a stale reveal when the match starts", async () => {
    const lobby = await createLobby({ members: 2 });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.answerRevealed": true } }
    );

    await lobby.start();

    expect((await lobby.document()).gameState.answerRevealed).toBe(false);
  });

  it.each(["Hint Boost", "Double Points"])(
    "refuses %s with 409 and spends nothing",
    async (powerupName) => {
      const lobby = await createLobby({ members: 2 });
      const [player] = lobby.players;
      await Profile.updateOne(
        { username: player.username },
        { powerups: { hintBoosts: 2, addTimes: 2, doublePoints: 2 } }
      );

      const res = await call("post", lobby, "use-powerup", player, {
        powerupName
      });

      expect(res.status).toBe(409);
      const { powerups } = await Profile.findOne({
        username: player.username
      }).lean();
      expect(powerups).toEqual({ hintBoosts: 2, addTimes: 2, doublePoints: 2 });
      const stored = await lobby.document();
      expect(stored.gameState.playerStates[player.username].powerups).toEqual({
        "Hint Boost": [],
        "Add Time": false,
        "Double Points": false
      });
    }
  );
});

describe("refusals that are not about the session", () => {
  it("answers 403 when the host kicks themselves", async () => {
    const lobby = await createLobby({ members: 2 });

    const res = await call("post", lobby, "kick", lobby.host, {
      usernameToKick: lobby.host.username
    });

    expect(res.status).toBe(403);
  });

  it("answers 409 when advancing before the round may end", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await lobby.advance(lobby.host);

    expect(res.status).toBe(409);
  });
});

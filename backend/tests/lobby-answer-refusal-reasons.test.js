import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const stateOf = async (lobby) => (await lobby.document()).gameState;
const wrongOption = async (lobby) => ((await lobby.correctOption()) % 4) + 1;
const submitFor = (lobby, player, body) =>
  request
    .post(`/api/lobby/submit/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

describe("telling a player why an answer was refused", () => {
  it("asks for the unlock when the answer is locked and the round is still open", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [player] = lobby.players;
    await lobby.answerAndLock(player);

    const res = await lobby.submit(player, await wrongOption(lobby));

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Unlock your answer to change it." });
    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });

  it("says the round is over, not to unlock, when everyone locked in and it closed early", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    for (const player of lobby.players) await lobby.answerAndLock(player);
    expect((await stateOf(lobby)).phase).toBe("CLOSED");

    const res = await lobby.submit(lobby.players[0], await wrongOption(lobby));

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "The round is over." });
  });

  it("says time is up, not to unlock, to a player past their own cutoff while another's extra time keeps the round open", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [buyer, late] = lobby.players;
    const now = Date.now();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $set: {
          "gameState.deadlineAt": new Date(now - 2000),
          "gameState.closeAt": new Date(now + 60_000),
          [`gameState.playerStates.${buyer.username}.extraMs`]: 60_000
        }
      }
    );

    const res = await lobby.submit(late, await wrongOption(lobby));

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Time is up." });
    expect((await stateOf(lobby)).phase).toBe("OPEN");
  });

  it("leaves a closed round closed when an answer to it is refused after its intermission ran out", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    for (const player of lobby.players) await lobby.answerAndLock(player);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.intermissionEnd": new Date(Date.now() - 60_000) } }
    );

    const res = await lobby.submit(lobby.players[0], await wrongOption(lobby));

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "The round is over." });
    expect(await stateOf(lobby)).toMatchObject({ phase: "CLOSED", round: 1 });
  });

  it("says the game has not started to an answer sent to a waiting lobby", async () => {
    const lobby = await createLobby({ members: 2 });

    const res = await lobby.submit(lobby.players[0], 1);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "The game has not started." });
  });

  it("refuses an answer for an earlier round, even when the same option is stored for this one", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    for (const player of lobby.players) await lobby.answerAndLock(player);
    for (const player of lobby.players) await lobby.advance(player);
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 2 });
    const [player] = lobby.players;
    const option = await wrongOption(lobby);
    expect((await lobby.submit(player, option)).status).toBe(200);

    const same = await submitFor(lobby, player, { round: 1, option });
    const other = await submitFor(lobby, player, {
      round: 1,
      option: (option % 4) + 1
    });

    for (const res of [same, other]) {
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: "That round is over." });
    }
    expect((await stateOf(lobby)).answers[player.username].option).toBe(option);
  });
});

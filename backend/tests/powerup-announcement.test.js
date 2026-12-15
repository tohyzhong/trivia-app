import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { give, stockOf, use } from "./helpers/powerups.js";

const OLD = new Date(0);
const markIdle = (lobby) =>
  Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    { $set: { lastActivity: OLD } }
  );

describe("using a power-up", () => {
  it("tells that lobby's room in chat, and touches no other lobby", async () => {
    const other = await createLobby({ members: 2 });
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [player] = lobby.players;
    await give(player, { doublePoints: 1 });
    await markIdle(lobby);
    await markIdle(other);
    const otherBefore = await other.document();
    socketFake.reset();

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(200);
    const stored = await lobby.document();
    expect(stored.chatMessages.at(-1)).toMatchObject({
      sender: "System",
      message: `${player.username} used Double Points.`
    });
    expect(Date.now() - stored.lastActivity.getTime()).toBeLessThan(60_000);
    const told = socketFake.emitted.filter(
      ({ room, event }) => room === lobby.lobbyId && event === "updateChat"
    );
    expect(told.at(-1).payload.chatMessages.at(-1).message).toBe(
      `${player.username} used Double Points.`
    );
    const otherAfter = await other.document();
    expect(otherAfter.chatMessages).toEqual(otherBefore.chatMessages);
    expect(otherAfter.lastActivity).toEqual(OLD);
  });

  it("sends the room the round's state only for a power-up that moves the clock", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [first, second] = lobby.players;
    await give(first, { doublePoints: 1 });
    await give(second, { addTimes: 1 });
    const framesOf = (event) =>
      socketFake.emitted.filter(
        (frame) => frame.room === lobby.lobbyId && frame.event === event
      );
    socketFake.reset();

    expect((await use(lobby, first, "Double Points")).status).toBe(200);

    expect(framesOf("updateChat")).toHaveLength(1);
    expect(framesOf("updateState")).toHaveLength(0);

    expect((await use(lobby, second, "Add Time")).status).toBe(200);

    expect(framesOf("updateState")).toHaveLength(1);
  });

  it("answers 400 once the round has closed, and keeps the player's stock", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    for (const player of lobby.players) await lobby.answerAndLock(player);
    const [player] = lobby.players;
    await give(player, { doublePoints: 1 });

    const res = await use(lobby, player, "Double Points");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      message: "You cannot use powerups after the round has ended."
    });
    expect((await stockOf(player)).doublePoints).toBe(1);
  });
});

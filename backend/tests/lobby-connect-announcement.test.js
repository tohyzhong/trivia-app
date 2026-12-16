import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const connect = (lobby, player) =>
  request
    .post(`/api/lobby/connect/${lobby.lobbyId}`)
    .set("Cookie", player.cookie);
const messages = (lines) => lines.map(({ message }) => message);
const chatFrames = () =>
  socketFake.emitted.filter(({ event }) => event === "updateChat");

describe("connecting to a lobby", () => {
  it("answers with the connected line and sends it to the lobby's room", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    const line = `${player.username} has connected.`;
    socketFake.reset();

    const res = await connect(lobby, player);

    expect(messages(res.body.lobbyDetails.chatMessages).at(-1)).toBe(line);
    expect(chatFrames()).toHaveLength(1);
    expect(chatFrames()[0].room).toBe(lobby.lobbyId);
    expect(messages(chatFrames()[0].payload.chatMessages).at(-1)).toBe(line);
  });

  it("sends no chat when it adds no line", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    await connect(lobby, player);
    socketFake.reset();

    const res = await connect(lobby, player);

    expect(res.status).toBe(200);
    expect(chatFrames()).toEqual([]);
  });

  it("counts as lobby activity, so a lobby its players return to does not expire", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    await connect(lobby, player);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { lastActivity: new Date(0) } }
    );

    await connect(lobby, player);

    const { lastActivity } = await lobby.document();
    expect(Date.now() - lastActivity.getTime()).toBeLessThan(60_000);
  });

  it("tells the lobby's room who is in it and who hosts it", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players.map(({ username }) => username);
    socketFake.reset();

    await connect(lobby, lobby.players[1]);

    const frames = socketFake.emitted.filter(
      ({ event }) => event === "updateUsers"
    );
    expect(frames).toHaveLength(1);
    expect(frames[0].room).toBe(lobby.lobbyId);
    expect(frames[0].payload.host).toBe(host);
    expect(Object.keys(frames[0].payload.players).sort()).toEqual(
      [host, guest].sort()
    );
  });
});

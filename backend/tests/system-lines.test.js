import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

const post = (lobby, action, player) =>
  request
    .post(`/api/lobby/${action}/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send({});

const stored = async (lobby) => (await lobby.document()).chatMessages;

const connectedLines = async (lobby, player) =>
  (await stored(lobby)).filter(
    (line) => line.message === `${player.username} has connected.`
  );

describe("lines written by the game", () => {
  it("carry the system flag, and a player's message never does", async () => {
    const lobby = await createLobby({
      members: 3,
      usernames: ["System", "guestb", "guestc"]
    });
    const [impostor, , leaver] = lobby.players;

    const chat = (body) =>
      request
        .post(`/api/lobby/chat/${lobby.lobbyId}`)
        .set("Cookie", impostor.cookie)
        .send(body);
    expect((await chat({ message: "forged", system: true })).status).toBe(400);
    expect((await chat({ message: "System" })).status).toBe(200);
    await post(lobby, "connect", impostor);
    await post(lobby, "leave", leaver);

    const lines = await stored(lobby);
    const typed = lines.find((line) => line.message === "System");
    expect(typed).toMatchObject({ sender: "System" });
    expect(typed).not.toHaveProperty("system");
    expect(lines.at(-1)).toMatchObject({
      message: "guestc has left.",
      system: true
    });
    const gameLines = lines.filter((line) => line.sender === "System");
    expect(gameLines.filter((line) => line.system !== true)).toEqual([typed]);
  });
});

describe("the connected line", () => {
  it("is added once for 10 connects within a minute", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;

    for (let n = 0; n < 10; n++)
      expect((await post(lobby, "connect", player)).status).toBe(200);

    const lines = await connectedLines(lobby, player);
    expect(lines).toHaveLength(1);
    expect(lines[0].system).toBe(true);
  });

  it("is added again once a minute has passed", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    await post(lobby, "connect", player);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $set: {
          [`connectAnnounced.${player.username}`]: new Date(Date.now() - 61_000)
        }
      }
    );

    await post(lobby, "connect", player);

    expect(await connectedLines(lobby, player)).toHaveLength(2);
  });

  it("is kept per player", async () => {
    const lobby = await createLobby({ members: 2 });
    const [first, second] = lobby.players;

    await post(lobby, "connect", first);
    await post(lobby, "connect", second);

    expect(await connectedLines(lobby, first)).toHaveLength(1);
    expect(await connectedLines(lobby, second)).toHaveLength(1);
  });

  it("is never added for a chat-banned player, who still connects", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    await User.updateOne({ username: player.username }, { chatBan: true });

    const res = await post(lobby, "connect", player);

    expect(res.status).toBe(200);
    expect(await connectedLines(lobby, player)).toHaveLength(0);
  });

  it("is added once when two connects race", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;

    await Promise.all([
      post(lobby, "connect", player),
      post(lobby, "connect", player)
    ]);

    expect(await connectedLines(lobby, player)).toHaveLength(1);
  });
});

describe("the connect throttle record", () => {
  it("is not sent in the connect response or in any socket frame", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    socketFake.emitted.length = 0;

    const res = await post(lobby, "connect", player);

    expect(res.status).toBe(200);
    expect(await connectedLines(lobby, player)).toHaveLength(1);
    expect(res.body.lobbyDetails).not.toHaveProperty("connectAnnounced");
    expect(JSON.stringify(socketFake.emitted)).not.toContain(
      "connectAnnounced"
    );
  });

  it("loses the entry of a player who leaves or is kicked, and keeps the others", async () => {
    const lobby = await createLobby({ members: 4 });
    const [host, leaver, kicked, stayer] = lobby.players;
    for (const player of lobby.players) await post(lobby, "connect", player);

    await post(lobby, "leave", leaver);
    await request
      .post(`/api/lobby/kick/${lobby.lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ usernameToKick: kicked.username, isRejection: false });

    const { connectAnnounced } = await lobby.document();
    expect(Object.keys(connectAnnounced).sort()).toEqual(
      [host.username, stayer.username].sort()
    );
  });
});

describe("every line a lobby flow writes", () => {
  const gameLines = async (lobby) =>
    (await stored(lobby)).filter((line) => line.sender === "System");

  it.each([
    ["created, approval and settings change (classic)", "versus-classic", 2],
    ["created (knowledge)", "solo-knowledge", 1]
  ])("carry the flag when %s", async (_name, type, members) => {
    const lobby = await createLobby({ type, members });

    const lines = await gameLines(lobby);

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => line.system === true)).toBe(true);
  });

  it("carry the flag after a kick and a power-up", async () => {
    const lobby = await createLobby({ members: 3 });
    const [host, , guest] = lobby.players;
    await request
      .post(`/api/lobby/kick/${lobby.lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ usernameToKick: guest.username, isRejection: false });
    await lobby.start();
    await Profile.updateOne(
      { username: host.username },
      { $set: { "powerups.addTimes": 1 } }
    );
    const used = await request
      .post(`/api/lobby/use-powerup/${lobby.lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ powerupName: "Add Time" });

    const lines = await gameLines(lobby);

    expect(used.status).toBe(200);
    expect(lines.map((line) => line.message)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("kicked"),
        expect.stringContaining("used Add Time")
      ])
    );
    expect(lines.every((line) => line.system === true)).toBe(true);
  });
});

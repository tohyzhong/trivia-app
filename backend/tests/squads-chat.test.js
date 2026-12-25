import { afterEach, describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { choose, teamsLobby } from "./helpers/squadLobby.js";
import {
  connectClient,
  settle,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { request } from "./helpers/testApp.js";

const SECRET = "the answer is the second one";
const REFUSAL = "Team chat is open only to a team during a match.";

const say = (lobby, player, message, team = true) =>
  request
    .post(`/api/lobby/chat/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send({ message, team });

const connectReply = async (lobby, player) =>
  (
    await request
      .post(`/api/lobby/connect/${lobby.lobbyId}`)
      .set("Cookie", player.cookie)
  ).body.lobbyDetails;

const texts = (lines) => lines.map((line) => line.message);

// Two against two, running: players 0 and 2 are team A, players 1 and 3 team B.
async function runningMatch() {
  const lobby = await teamsLobby(["A", "B", "A", "B"]);
  await lobby.start();
  return lobby;
}

const teamLineEvents = () =>
  socketFake.emitted.filter((entry) => entry.event === "updateSquadChat");

let server;
const clients = [];

afterEach(async () => {
  clients.splice(0).forEach((client) => client.close());
  await server?.close();
  server = null;
});

describe("a team chat line", () => {
  it("never reaches the other team, on any path, a disconnect afterwards included", async () => {
    server = await startSocketServer();
    socketFake.live = server.io;
    const lobby = await runningMatch();
    const received = [];
    for (const [i, player] of lobby.players.entries()) {
      const client = await connectClient(server.url, player.cookie);
      clients.push(client);
      received[i] = [];
      client.onAny((event, payload) => received[i].push({ event, payload }));
    }
    for (const client of clients) await settle(client);
    const [a, b, c, d] = clients;

    const heard = waitFor(c, "updateSquadChat");
    expect((await say(lobby, lobby.players[0], SECRET)).status).toBe(200);
    expect((await heard).chatMessage.message).toBe(SECRET);

    expect(
      texts((await connectReply(lobby, lobby.players[2])).squadChat)
    ).toEqual([SECRET]);
    expect((await connectReply(lobby, lobby.players[1])).squadChat).toEqual([]);
    expect(texts((await a.emitWithAck("resync")).squadChat)).toEqual([SECRET]);
    const resynced = await b.emitWithAck("resync");
    expect(resynced.squadChat).toEqual([]);
    const connected = await connectReply(lobby, lobby.players[3]);
    await say(lobby, lobby.players[2], "a line for everyone", false);

    const announced = new Promise((resolve) =>
      d.on("updateChat", ({ chatMessages }) => {
        if (chatMessages?.some((m) => m.message.endsWith("disconnected.")))
          resolve(chatMessages);
      })
    );
    a.close();
    const chat = await announced;
    await settle(b);

    expect(texts(chat)).toContain("a line for everyone");
    const { chatMessages } = await lobby.document();
    for (const seen of [
      resynced,
      connected,
      chat,
      chatMessages,
      received[1],
      received[3]
    ]) {
      expect(JSON.stringify(seen)).not.toContain(SECRET);
    }
  });

  it("goes only to the team's players who are still in the lobby", async () => {
    const lobby = await runningMatch();
    const [first, , third] = lobby.players;
    await lobby.leave(third);
    socketFake.emitted.length = 0;

    await say(lobby, first, SECRET);

    expect(teamLineEvents().map((entry) => entry.room)).toEqual([
      `user:${first.username}`
    ]);
  });

  it("keeps the newest 100 lines of a team", async () => {
    const lobby = await runningMatch();
    const old = Array.from({ length: 100 }, (_, i) => ({
      sender: "x",
      message: `old ${i}`
    }));
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.squadChat.A": old } }
    );

    await say(lobby, lobby.players[0], SECRET);

    const lines = (await lobby.document()).gameState.squadChat.A;
    expect(lines).toHaveLength(100);
    expect(lines.at(-1).message).toBe(SECRET);
  });

  const nothingStored = async (lobby) => {
    const document = await lobby.document();
    expect(JSON.stringify(document)).not.toContain(SECRET);
    expect(teamLineEvents()).toEqual([]);
  };

  it.each([
    ["while the lobby waits", () => teamsLobby(["A", "B", "A", "B"])],
    [
      "in a match without teams",
      async () => {
        const lobby = await createLobby();
        await lobby.start();
        return lobby;
      }
    ]
  ])("is refused %s", async (_case, setUp) => {
    const lobby = await setUp();

    const res = await say(lobby, lobby.host, SECRET);

    expect(res.body.message).toBe(REFUSAL);
    expect(res.status).toBe(403);
    await nothingStored(lobby);
  });

  it("is refused from a member who left, as from anyone without a team chat", async () => {
    const lobby = await runningMatch();
    const [, , third] = lobby.players;
    await lobby.leave(third);

    const res = await say(lobby, third, SECRET);

    expect(res.body.message).toBe(REFUSAL);
    expect(res.status).toBe(403);
    await nothingStored(lobby);
  });

  it("is refused from somebody outside the lobby", async () => {
    const lobby = await runningMatch();
    const other = await runningMatch();

    expect((await say(lobby, other.host, SECRET)).status).toBe(404);
    await nothingStored(lobby);
  });

  it("is checked like any chat line", async () => {
    const lobby = await runningMatch();
    const [first] = lobby.players;

    expect((await say(lobby, first, "x".repeat(301))).status).toBe(400);
    await User.updateOne({ username: first.username }, { chatBan: true });
    expect((await say(lobby, first, SECRET)).status).toBe(403);
    await nothingStored(lobby);
  });
});

describe("after a teams match", () => {
  it("shows the teams' results, keeps the chosen sides and drops the match's team fields", async () => {
    const lobby = await runningMatch();
    const [first] = lobby.players;
    await say(lobby, first, SECRET);
    for (let round = 1; round <= 3; round++) {
      for (const player of lobby.players) {
        await lobby.submit(player, await lobby.correctOption());
      }
      await lobby.lockAll();
      for (const player of lobby.players) {
        await lobby.advance(player, { round });
      }
    }

    const { gameState, players } = await lobby.document();
    const { squadChat } = await connectReply(lobby, first);

    expect(gameState.phase).toBe("LOBBY");
    expect(gameState.squads).toBeUndefined();
    expect(gameState.squadChat).toBeUndefined();
    expect(squadChat).toEqual([]);
    expect(players[first.username].team).toBe("A");
    expect(gameState.lastMatch[first.username]).toMatchObject({ team: "A" });
    expect(
      (await connectReply(lobby, first)).gameState.lastMatch[first.username]
    ).toMatchObject({ team: "A", teamWon: expect.any(Boolean) });
  });

  it("lets a player move to the other side for the next match", async () => {
    const lobby = await teamsLobby(["A", "B", "A", "B"]);

    await choose(lobby, lobby.host, "B");

    expect((await lobby.document()).players[lobby.host.username].team).toBe(
      "B"
    );
  });
});

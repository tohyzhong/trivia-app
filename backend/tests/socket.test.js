import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import {
  collect,
  connectClient,
  newClient,
  settle,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { createUser, fixtures } from "./helpers/users.js";

let server;
const clients = [];

const connect = async (cookie, origin) => {
  const client = await connectClient(server.url, cookie, origin);
  clients.push(client);
  return client;
};

// The server joins a socket to its lobby after the connect, so tests wait for the room to fill.
const inRoom = (room, count) =>
  vi.waitFor(async () =>
    expect(await server.io.in(room).fetchSockets()).toHaveLength(count)
  );

describe("socket server", () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
  });

  describe("rooms", () => {
    it("puts a member in the lobby the database says they are in, and a stranger in none", async () => {
      const { lobbyId, host } = await createLobby({ members: 2 });
      const stranger = await createUser();
      server = await startSocketServer();
      const member = await connect(host.cookie);
      const outsider = await connect(stranger.cookie);
      await inRoom(lobbyId, 1);
      const memberGets = waitFor(member, "ping");
      const outsiderGets = collect(outsider, "ping");

      server.io.to(lobbyId).emit("ping", 1);

      expect(await memberGets).toBe(1);
      await settle(outsider);
      expect(outsiderGets).toEqual([]);
    });

    it("ignores a client that asks to join a room", async () => {
      const { lobbyId } = await createLobby({ members: 2 });
      server = await startSocketServer();
      const outsider = await connect(fixtures.basic.cookie);
      const gets = collect(outsider, "ping");

      outsider.emit("joinLobby", lobbyId);
      outsider.emit("joinLobby", `user:${fixtures.admin.username}`);
      await settle(outsider);
      server.io.to(lobbyId).emit("ping", 1);
      server.io.to(`user:${fixtures.admin.username}`).emit("ping", 2);
      await settle(outsider);

      expect(gets).toEqual([]);
    });

    it("keeps a member in the lobby when the client asks to leave it", async () => {
      const { lobbyId, host } = await createLobby({ members: 2 });
      server = await startSocketServer();
      const member = await connect(host.cookie);
      await inRoom(lobbyId, 1);

      member.emit("leaveLobby", lobbyId);
      await settle(member);
      const gets = waitFor(member, "ping");
      server.io.to(lobbyId).emit("ping", 1);

      expect(await gets).toBe(1);
    });

    it("delivers a lobby event to a player who is put in the room after connecting", async () => {
      const { lobbyId } = await createLobby({ members: 2 });
      server = await startSocketServer();
      const late = await connect(fixtures.basic.cookie);
      const gets = waitFor(late, "ping");

      server.io.in(`user:${fixtures.basic.username}`).socketsJoin(lobbyId);
      server.io.to(lobbyId).emit("ping", 1);

      expect(await gets).toBe(1);
    });

    it("does not put a game-banned member in the lobby room on connect", async () => {
      const { lobbyId, players } = await createLobby({ members: 2 });
      const [host, guest] = players;
      await User.updateOne({ username: guest.username }, { gameBan: true });
      server = await startSocketServer();
      await connect(host.cookie);
      const banned = await connect(guest.cookie);
      const gets = collect(banned, "ping");

      await inRoom(lobbyId, 1);
      await inRoom(`user:${guest.username}`, 1);
      server.io.to(lobbyId).emit("ping", 1);
      await settle(banned);

      expect(gets).toEqual([]);
    });

    it("does not put a game-banned member's tabs in the lobby room through /connect", async () => {
      const { lobbyId, players } = await createLobby({ members: 2 });
      const [host, guest] = players;
      await User.updateOne({ username: guest.username }, { gameBan: true });
      server = await startSocketServer();
      socketFake.live = server.io;
      await connect(host.cookie);
      const banned = await connect(guest.cookie);
      const gets = collect(banned, "ping");

      await request
        .post(`/api/lobby/connect/${lobbyId}`)
        .set("Cookie", guest.cookie);
      await inRoom(lobbyId, 1);
      server.io.to(lobbyId).emit("ping", 1);
      await settle(banned);

      expect(gets).toEqual([]);
    });

    it("lets an approval that lands while the lobby is being read reach the connecting socket", async () => {
      const { lobbyId } = await createLobby({ members: 2 });
      const stranger = await createUser();
      const reading = Promise.withResolvers();
      const release = Promise.withResolvers();
      vi.spyOn(Lobby.collection, "findOne").mockImplementation(async () => {
        reading.resolve();
        await release.promise;
        return null;
      });
      server = await startSocketServer();
      const client = await newClient(server.url, stranger.cookie);
      clients.push(client);
      const connected = waitFor(client, "connect");
      await reading.promise;

      server.io.in(`user:${stranger.username}`).socketsJoin(lobbyId);
      release.resolve();
      await connected;
      const gets = waitFor(client, "ping", 500);
      server.io.to(lobbyId).emit("ping", 1);

      expect(await gets).toBe(1);
    });

    it("stops a kicked player's events while the other members still get them", async () => {
      const { lobbyId, players } = await createLobby({ members: 3 });
      const [host, kicked, other] = players;
      server = await startSocketServer();
      socketFake.live = server.io;
      const hostTab = await connect(host.cookie);
      const kickedTab = await connect(kicked.cookie);
      const otherTab = await connect(other.cookie);
      await inRoom(lobbyId, 3);
      const kickedGets = collect(kickedTab, "ping");
      const kickNotice = waitFor(kickedTab, "kickUser");

      const res = await request
        .post(`/api/lobby/kick/${lobbyId}`)
        .set("Cookie", host.cookie)
        .send({ usernameToKick: kicked.username, isRejection: false });
      expect(res.status).toBe(200);
      expect(await kickNotice).toBe(lobbyId);
      const hostGets = waitFor(hostTab, "ping");
      const otherGets = waitFor(otherTab, "ping");
      server.io.to(lobbyId).emit("ping", 1);

      expect([await hostGets, await otherGets]).toEqual([1, 1]);
      await settle(kickedTab);
      expect(kickedGets).toEqual([]);
    });

    it("keeps every tab of one account connected and in its user room", async () => {
      server = await startSocketServer();
      const tabs = [];
      for (let i = 0; i < 4; i++)
        tabs.push(await connect(fixtures.basic.cookie));
      const gets = tabs.map((tab) => waitFor(tab, "ping"));

      server.io.to(`user:${fixtures.basic.username}`).emit("ping", 1);

      expect(await Promise.all(gets)).toEqual([1, 1, 1, 1]);
      expect(tabs.every((tab) => tab.connected)).toBe(true);
    });
  });
});

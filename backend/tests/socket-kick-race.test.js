import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  collect,
  connectClient,
  settle,
  startSocketServer
} from "./helpers/socketClient.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

let server;
const clients = [];

const connect = async (cookie) => {
  const client = await connectClient(server.url, cookie);
  clients.push(client);
  return client;
};

const removeFromLobby = (lobbyId, username) =>
  Lobby.collection.updateOne(
    { lobbyId },
    { $unset: { [`players.${username}`]: "" } }
  );

// Runs `during` once, right after the first read of the lobby that holds `username` returns and
// before the caller acts on it. `idle()` resolves when every such read, including ones issued
// while it waits, has returned and the code that was waiting on it has run.
function duringFirstMembershipRead(username, during) {
  const real = Lobby.collection.findOne.bind(Lobby.collection);
  const reads = [];
  let pending = true;
  vi.spyOn(Lobby.collection, "findOne").mockImplementation(
    (filter, ...rest) => {
      if (!(`players.${username}` in filter)) return real(filter, ...rest);
      const read = real(filter, ...rest).then(async (found) => {
        if (pending) {
          pending = false;
          await during();
        }
        return found;
      });
      reads.push(read);
      return read;
    }
  );
  return {
    async idle() {
      for (let seen = 0; seen < reads.length;) {
        seen = reads.length;
        await Promise.all(reads);
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  clients.splice(0).forEach((client) => client.close());
  await server?.close();
});

describe("a player kicked while a socket is joining the lobby room", () => {
  it("is left out of the room by the connecting socket", async () => {
    const { lobbyId, players } = await createLobby({ members: 2 });
    const [, kicked] = players;
    const reads = duringFirstMembershipRead(kicked.username, () =>
      removeFromLobby(lobbyId, kicked.username)
    );
    server = await startSocketServer();
    const tab = await connect(kicked.cookie);
    const gets = collect(tab, "ping");

    await reads.idle();
    server.io.to(lobbyId).emit("ping", 1);
    await settle(tab);

    expect(
      await server.io.in(`user:${kicked.username}`).fetchSockets()
    ).toHaveLength(1);
    expect(await server.io.in(lobbyId).fetchSockets()).toHaveLength(0);
    expect(gets).toEqual([]);
  });

  it("is left out of the room by a connecting socket whose membership recheck fails", async () => {
    const { lobbyId, players } = await createLobby({ members: 2 });
    const [, member] = players;
    const real = Lobby.collection.findOne.bind(Lobby.collection);
    let reads = 0;
    // The first read finds the lobby; the recheck after the join fails.
    vi.spyOn(Lobby.collection, "findOne").mockImplementation(
      (filter, ...rest) =>
        `players.${member.username}` in filter && ++reads === 2
          ? Promise.reject(new Error("recheck failed"))
          : real(filter, ...rest)
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    server = await startSocketServer();
    const tab = await connect(member.cookie);
    const gets = collect(tab, "ping");

    await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
    server.io.to(lobbyId).emit("ping", 1);
    await settle(tab);

    expect(await server.io.in(lobbyId).fetchSockets()).toHaveLength(0);
    expect(gets).toEqual([]);
  });

  it("is left out of the room by the approval that joined them", async () => {
    const { lobbyId, host } = await createLobby({ members: 1 });
    const requester = await createUser();
    server = await startSocketServer();
    socketFake.live = server.io;
    await connect(host.cookie);
    const tab = await connect(requester.cookie);
    const gets = collect(tab, "ping");
    await request
      .post(`/api/lobby/requestjoin/${lobbyId}`)
      .set("Cookie", requester.cookie)
      .send({ player: requester.username });
    // The kick lands after the approval is stored and before it joins the room.
    interleave("findOneAndUpdate", {
      matches: (filter) => `joinRequests.${requester.username}` in filter,
      after: true,
      during: async () => {
        await removeFromLobby(lobbyId, requester.username);
        server.io.in(`user:${requester.username}`).socketsLeave(lobbyId);
      }
    });

    const res = await request
      .post(`/api/lobby/approve/${lobbyId}`)
      .set("Cookie", host.cookie)
      .send({
        usernameToApprove: requester.username,
        gameType: "versus-classic"
      });
    server.io.to(lobbyId).emit("ping", 1);
    await settle(tab);

    expect(res.status).toBe(200);
    expect(await server.io.in(lobbyId).fetchSockets()).toHaveLength(1);
    expect(gets).toEqual([]);
  });

  it("is left out of the room by /connect", async () => {
    const { lobbyId, players } = await createLobby({ members: 2 });
    const [host, kicked] = players;
    server = await startSocketServer();
    socketFake.live = server.io;
    await connect(host.cookie);
    const tab = await connect(kicked.cookie);
    await vi.waitFor(async () =>
      expect(await server.io.in(lobbyId).fetchSockets()).toHaveLength(2)
    );
    const gets = collect(tab, "ping");
    // The kick lands after /connect has checked the player and before it joins the room.
    interleave("findOneAndUpdate", {
      matches: (filter) => `players.${kicked.username}` in filter,
      after: true,
      during: async () => {
        await removeFromLobby(lobbyId, kicked.username);
        server.io.in(`user:${kicked.username}`).socketsLeave(lobbyId);
      }
    });

    await request
      .post(`/api/lobby/connect/${lobbyId}`)
      .set("Cookie", kicked.cookie);
    server.io.to(lobbyId).emit("ping", 1);
    await settle(tab);

    expect(await server.io.in(lobbyId).fetchSockets()).toHaveLength(1);
    expect(gets).toEqual([]);
  });
});

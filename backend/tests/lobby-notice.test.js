import { afterEach, describe, expect, it, vi } from "vitest";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  collect,
  connectClient,
  settle,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { request } from "./helpers/testApp.js";

const leave = (lobbyId, host, guest) =>
  request
    .post(`/api/lobby/leave/${lobbyId}`)
    .set("Cookie", guest.cookie)
    .send({ player: guest.username });

const kick = (lobbyId, host, guest) =>
  request
    .post(`/api/lobby/kick/${lobbyId}`)
    .set("Cookie", host.cookie)
    .send({ usernameToKick: guest.username, isRejection: false });

describe("the notice that an account is out of a lobby", () => {
  let server;
  const clients = [];

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
  });

  const connect = async (player) => {
    const client = await connectClient(server.url, player.cookie);
    clients.push(client);
    return client;
  };

  it.each([
    ["leaves", leave],
    ["is kicked", kick]
  ])(
    "reaches every tab of an account that %s, and no other member",
    async (_, takeOut) => {
      const { lobbyId, players } = await createLobby({ members: 2 });
      const [host, guest] = players;
      server = await startSocketServer();
      socketFake.live = server.io;
      const tabs = [await connect(guest), await connect(guest)];
      const member = await connect(host);
      // The server joins a socket to its lobby after the connect.
      await vi.waitFor(async () =>
        expect(await server.io.in(lobbyId).fetchSockets()).toHaveLength(3)
      );
      const notices = tabs.map((tab) => waitFor(tab, "updateKick"));
      const others = collect(member, "updateKick");

      const res = await takeOut(lobbyId, host, guest);

      expect(res.status).toBe(200);
      expect(await Promise.all(notices)).toEqual([lobbyId, lobbyId]);
      await settle(member);
      expect(others).toEqual([]);
    }
  );
});

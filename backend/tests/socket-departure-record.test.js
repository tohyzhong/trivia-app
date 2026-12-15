import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  connectClient,
  settle,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { createUser } from "./helpers/users.js";

// The server waits 2 s for a tab to come back before it calls the account gone.
const TEST_TIMEOUT = 15000;

describe("the record of a player's departure", () => {
  let server;
  const clients = [];

  const connect = async (cookie) => {
    server ??= await startSocketServer();
    const client = await connectClient(server.url, cookie);
    clients.push(client);
    return client;
  };

  afterEach(async () => {
    vi.restoreAllMocks();
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
    server = undefined;
  });

  const departures = async (lobby) =>
    (await lobby.document()).chatMessages.filter((entry) =>
      entry.message.endsWith(" has disconnected.")
    );

  it(
    "is a System message in the chat of the lobby the player is in, and counts as activity there",
    async () => {
      const bystanders = await createLobby({ members: 2 });
      const lobby = await createLobby({ members: 2 });
      const [host, guest] = lobby.players;
      const long = new Date(0);
      await Lobby.collection.updateMany({}, { $set: { lastActivity: long } });
      const watcher = await connect(host.cookie);
      const tab = await connect(guest.cookie);

      const told = waitFor(watcher, "updateChat", 10_000);
      const before = Date.now();
      tab.close();
      const { chatMessages } = await told;

      expect(chatMessages.at(-1)).toMatchObject({
        sender: "System",
        message: `${guest.username} has disconnected.`
      });
      expect(await departures(bystanders)).toHaveLength(0);
      expect(await departures(lobby)).toHaveLength(1);
      const { lastActivity } = await lobby.document();
      expect(lastActivity.getTime()).toBeGreaterThanOrEqual(before);
      const other = await bystanders.document();
      expect(other.lastActivity.getTime()).toBe(long.getTime());
    },
    TEST_TIMEOUT
  );

  it(
    "is not made for a player who is in no lobby, and nothing is logged as an error",
    async () => {
      const lobby = await createLobby({ members: 2 });
      const stranger = await createUser();
      const errors = vi.spyOn(console, "error").mockImplementation(() => {});
      const watcher = await connect(lobby.host.cookie);
      const tab = await connect(stranger.cookie);
      const chats = [];
      watcher.on("updateChat", (payload) => chats.push(payload));
      const writes = [];
      const write = Lobby.collection.findOneAndUpdate.bind(Lobby.collection);
      vi.spyOn(Lobby.collection, "findOneAndUpdate").mockImplementation(
        (...args) => {
          const result = write(...args);
          writes.push(result);
          return result;
        }
      );
      await settle(tab);

      tab.close();
      // The server looks for the player's lobby once the grace is over; wait for that to be done.
      await vi.waitFor(() => expect(writes).toHaveLength(1), {
        timeout: 10_000
      });
      expect(await writes[0]).toBeNull();
      await new Promise((resolve) => setImmediate(resolve));
      await settle(watcher);

      expect(chats).toEqual([]);
      expect(await departures(lobby)).toHaveLength(0);
      expect(errors).not.toHaveBeenCalled();
    },
    TEST_TIMEOUT
  );
});

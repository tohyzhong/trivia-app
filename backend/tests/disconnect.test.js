import { afterEach, describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { connectClient, startSocketServer } from "./helpers/socketClient.js";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// The server waits 2 s for a tab to come back before it calls the account gone.
const PAST_GRACE = 2500;
const TEST_TIMEOUT = 15000;

describe("a player's departure from the lobby chat", () => {
  let server;
  const clients = [];

  const connect = async (cookie) => {
    server ??= await startSocketServer();
    const client = await connectClient(server.url, cookie);
    clients.push(client);
    return client;
  };

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server?.close();
    server = undefined;
  });

  const departures = async (lobby, username) =>
    (await lobby.document()).chatMessages.filter(
      (entry) => entry.message === `${username} has disconnected.`
    );

  it(
    "is not posted when the account's tab comes back within the grace, as on a reload",
    async () => {
      const lobby = await createLobby({ members: 2 });
      const guest = lobby.players[1];
      const tab = await connect(guest.cookie);

      tab.close();
      await connect(guest.cookie);
      await pause(PAST_GRACE);

      expect(await departures(lobby, guest.username)).toHaveLength(0);
    },
    TEST_TIMEOUT
  );
});

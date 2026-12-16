import { afterEach, describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  connectClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";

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
    "is posted once, when the account's last tab closes, and not when only one of two closes",
    async () => {
      const lobby = await createLobby({ members: 2 });
      const [host, guest] = lobby.players;
      const watcher = await connect(host.cookie);
      const firstTab = await connect(guest.cookie);
      const secondTab = await connect(guest.cookie);

      firstTab.close();
      await pause(PAST_GRACE);
      expect(await departures(lobby, guest.username)).toHaveLength(0);

      const told = waitFor(watcher, "updateChat", PAST_GRACE + 1000);
      secondTab.close();
      const { chatMessages } = await told;

      expect(await departures(lobby, guest.username)).toHaveLength(1);
      expect(chatMessages.at(-1)).toMatchObject({
        message: `${guest.username} has disconnected.`,
        system: true
      });
    },
    TEST_TIMEOUT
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

  it(
    "is posted once when both tabs of an account close within the grace",
    async () => {
      const lobby = await createLobby({ members: 2 });
      const guest = lobby.players[1];
      const firstTab = await connect(guest.cookie);
      const secondTab = await connect(guest.cookie);

      firstTab.close();
      await pause(300);
      secondTab.close();
      await pause(PAST_GRACE + 300);

      expect(await departures(lobby, guest.username)).toHaveLength(1);
    },
    TEST_TIMEOUT
  );

  it(
    "is posted once when the server drops every tab of an account at the same moment",
    async () => {
      const lobby = await createLobby({ members: 2 });
      const guest = lobby.players[1];
      await connect(guest.cookie);
      await connect(guest.cookie);
      await connect(guest.cookie);

      server.io.in(`user:${guest.username}`).disconnectSockets(true);
      await pause(PAST_GRACE + 300);

      expect(await departures(lobby, guest.username)).toHaveLength(1);
    },
    TEST_TIMEOUT
  );

  it(
    "is posted once for a connection that keeps dropping and coming back within the grace",
    async () => {
      const lobby = await createLobby({ members: 2 });
      const guest = lobby.players[1];
      let tab = await connect(guest.cookie);

      for (let drop = 0; drop < 3; drop++) {
        tab.close();
        await pause(400);
        tab = await connect(guest.cookie);
      }
      tab.close();
      await pause(PAST_GRACE + 300);

      expect(await departures(lobby, guest.username)).toHaveLength(1);
    },
    TEST_TIMEOUT
  );
});

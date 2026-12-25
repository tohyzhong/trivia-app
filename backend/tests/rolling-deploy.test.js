import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_CHAT_MESSAGES } from "../game/chat.js";
import {
  INTERRUPTED_MESSAGE,
  migrateLegacyLobbies
} from "../game/transition.js";
import { balanceOf } from "../game/wallet.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { splitCurrency } from "../scripts/split-currency.js";
import { CLIENT_VERSION_HEADER } from "../utils/clientVersion.js";
import {
  BASE_CURRENCY,
  givePlayersCurrency,
  profileOf
} from "./helpers/finishedMatch.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  newClient,
  startSocketServer,
  waitFor
} from "./helpers/socketClient.js";
import { balancesOf, setBalances } from "./helpers/balances.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const OUTDATED = "A new version is available, please reload";
const VERSION = CLIENT_VERSION_HEADER;

afterEach(() => vi.restoreAllMocks());

describe("a build that predates the round protocol", () => {
  const lobbyRoute = "/api/lobby/check";

  it.each([
    ["an older build id", (req) => req.set(VERSION, "1")],
    ["a build id that is no number", (req) => req.set(VERSION, "latest")],
    ["a build id with a decimal point", (req) => req.set(VERSION, "2.5")],
    ["a build id in exponent form", (req) => req.set(VERSION, "1e3")],
    ["no build id", (req) => req.unset(VERSION)]
  ])(
    "gets 426 on a lobby route with %s, before its session is checked",
    async (_name, build) => {
      const res = await build(request.get(lobbyRoute));

      expect(res.status).toBe(426);
      expect(res.body).toEqual({ message: OUTDATED });
    }
  );

  it.each(["2", "40"])("passes with build id %s", async (version) => {
    const res = await request
      .get(lobbyRoute)
      .set("Cookie", fixtures.basic.cookie)
      .set(VERSION, version);

    expect(res.status).toBe(200);
  });

  it("is ignored by a route that is not a game route", async () => {
    const res = await request
      .get("/api/auth/me")
      .set("Cookie", fixtures.basic.cookie)
      .set(VERSION, "1");

    expect(res.status).toBe(200);
  });
});

describe("the socket handshake of a build that predates the round protocol", () => {
  let server;
  let client;

  afterEach(async () => {
    client?.close();
    await server?.close();
  });

  const handshake = async (auth) => {
    server = await startSocketServer();
    client = await newClient(
      server.url,
      fixtures.basic.cookie,
      undefined,
      auth
    );
    return Promise.race([
      waitFor(client, "connect").then(() => "connected"),
      waitFor(client, "connect_error").then((error) => error.message)
    ]);
  };

  it.each([
    ["an older build id", { clientVersion: 1 }],
    ["no build id", {}]
  ])("is refused with %s", async (_name, auth) => {
    expect(await handshake(auth)).toBe(OUTDATED);
  });

  it("connects with the current build id", async () => {
    expect(await handshake(undefined)).toBe("connected");
  });
});

describe("lobbies stored before the server ran the rounds", () => {
  const unphase = (lobby) =>
    Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $unset: {
          "gameState.phase": "",
          "gameState.round": "",
          "gameState.v": "",
          "gameState.deadlineAt": "",
          "gameState.closeAt": "",
          "gameState.intermissionEnd": ""
        }
      }
    );

  async function runningMatch(closed) {
    const lobby = await createLobby({ members: 2 });
    await givePlayersCurrency(lobby);
    await lobby.start();
    if (closed) {
      for (const player of lobby.players) {
        await lobby.submit(player, await lobby.correctOption());
      }
      await lobby.lockAll();
    }
    await unphase(lobby);
    return lobby;
  }

  it.each([
    ["an open round", false],
    ["a closed round", true]
  ])(
    "ends a match in %s without a payout and says why in its chat",
    async (_name, closed) => {
      const lobby = await runningMatch(closed);
      const [player] = lobby.players;
      const history = (await profileOf(player)).matchHistory;
      const info = vi.spyOn(console, "info").mockImplementation(() => {});

      const ended = await migrateLegacyLobbies();

      expect(ended).toBe(1);
      expect(info).toHaveBeenCalledTimes(1);
      const stored = await lobby.document();
      expect(stored.status).toBe("waiting");
      expect(stored.gameState).toMatchObject({ phase: "LOBBY", round: 0 });
      expect(stored.gameState.questionCategories).toEqual([]);
      for (const { username } of lobby.players) {
        expect(stored.gameState.playerStates[username].ready).toBe(false);
      }
      expect(stored.chatMessages.at(-1)).toMatchObject({
        sender: "System",
        system: true,
        message: INTERRUPTED_MESSAGE
      });
      const profile = await profileOf(player);
      expect(profile.coins).toEqual({ earned: 0, bought: BASE_CURRENCY });
      expect(profile.matchHistory).toEqual(history);
      await lobby.readyAll();
      expect((await lobby.start()).status).toBe(200);
    }
  );

  it("says why in a chat that had no messages field", async () => {
    const lobby = await runningMatch(false);
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $unset: { chatMessages: "" } }
    );
    vi.spyOn(console, "info").mockImplementation(() => {});

    await migrateLegacyLobbies();

    const { chatMessages } = await lobby.document();
    expect(chatMessages).toHaveLength(1);
    expect(chatMessages[0].message).toBe(INTERRUPTED_MESSAGE);
  });

  it("keeps the newest messages of a full chat, ending with why the match ended", async () => {
    const lobby = await runningMatch(false);
    const old = Array.from({ length: MAX_CHAT_MESSAGES + 5 }, (_, i) => ({
      sender: "ann",
      message: `m${i}`,
      timestamp: new Date()
    }));
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { chatMessages: old } }
    );
    vi.spyOn(console, "info").mockImplementation(() => {});

    await migrateLegacyLobbies();

    // MAX + 5 old messages and the new one: the 6 oldest (m0 to m5) go.
    const { chatMessages } = await lobby.document();
    expect(chatMessages).toHaveLength(MAX_CHAT_MESSAGES);
    expect(chatMessages[0].message).toBe("m6");
    expect(chatMessages.at(-1).message).toBe(INTERRUPTED_MESSAGE);
  });

  it("gives a waiting lobby its phase and logs nothing", async () => {
    const lobby = await createLobby({ members: 2 });
    await unphase(lobby);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    expect(await migrateLegacyLobbies()).toBe(0);

    expect(info).not.toHaveBeenCalled();
    expect((await lobby.document()).gameState).toMatchObject({
      phase: "LOBBY",
      round: 0
    });
    expect((await lobby.start()).status).toBe(200);
  });

  it("leaves a lobby that already has a phase alone", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const before = await lobby.document();

    await migrateLegacyLobbies();

    expect(await lobby.document()).toEqual(before);
  });
});

const SPLIT_SCRIPT = fileURLToPath(
  new URL("../scripts/split-currency.js", import.meta.url)
);

describe("balances stored before coins were split into earned and bought", () => {
  async function playerHolding(balances) {
    const { username } = await createUser();
    await setBalances(username, balances);
    return username;
  }

  it("moves the old balance to the bought coins, once however often the split runs", async () => {
    const old = await playerHolding({ currency: 120 });
    const mixed = await playerHolding({
      coins: { earned: 7, bought: 3 },
      currency: 20
    });

    const first = await splitCurrency();
    const second = await splitCurrency();

    expect([first.modified, second.modified]).toEqual([2, 0]);
    expect(await balancesOf(old)).toEqual({
      coins: { earned: 0, bought: 120 }
    });
    expect(await balancesOf(mixed)).toEqual({
      coins: { earned: 7, bought: 23 }
    });
  });

  it("counts what an older server adds after the split, and folds it in on the next run", async () => {
    const username = await playerHolding({ currency: 100 });
    await splitCurrency();

    await Profile.collection.updateOne({ username }, { $inc: { currency: 5 } });

    expect(balanceOf(await balancesOf(username))).toBe(105);
    expect((await splitCurrency()).modified).toBe(1);
    expect(await balancesOf(username)).toEqual({
      coins: { earned: 0, bought: 105 }
    });
  });

  // An empty value counts as unset, and keeps dotenv from filling it from a file.
  it.each(["CONNECTION_STRING", "NODE_ENV"])(
    "stops the split before it connects when %s is unset",
    (name) => {
      const child = spawnSync(process.execPath, [SPLIT_SCRIPT], {
        env: {
          ...process.env,
          CONNECTION_STRING: "unused",
          NODE_ENV: "test",
          [name]: ""
        },
        encoding: "utf8",
        timeout: 30_000
      });

      expect(child.status).toBe(1);
      expect(child.stderr).toContain("CONNECTION_STRING and NODE_ENV");
    }
  );
});

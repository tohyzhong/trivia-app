import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { createUser, loginAs } from "./helpers/users.js";
import { request } from "./helpers/testApp.js";

const STARTED = { message: "The game has already started." };

const requestJoin = (lobby, who) =>
  request
    .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
    .set("Cookie", who.cookie)
    .send({ player: who.username });

const approve = (lobby, who) =>
  request
    .post(`/api/lobby/approve/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie)
    .send({ usernameToApprove: who.username });

async function newcomer() {
  const { username } = await createUser();
  return { username, cookie: await loginAs(request, { username }) };
}

describe("starting without enough questions", () => {
  it("answers 409, which the host can act on, and stays in the lobby", async () => {
    const lobby = await createLobby({ members: 2 });
    await ClassicQuestion.deleteMany({});

    const res = await request
      .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie)
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.message).toContain("no questions available");
    expect((await lobby.document()).gameState.phase).toBe("LOBBY");
  });
});

const unready = (lobby, ...players) =>
  Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    {
      $set: Object.fromEntries(
        players.map((p) => [`players.${p.username}.ready`, false])
      )
    }
  );

const ban = (player) =>
  User.updateOne({ username: player.username }, { gameBan: true });

// Leaves `count` of the three questions the lobby's settings ask for.
const keepQuestions = async (count) => {
  const spare = await ClassicQuestion.find().skip(count);
  await ClassicQuestion.deleteMany({ _id: { $in: spare.map((q) => q._id) } });
};

// Each `arrange` changes a ready two-player lobby and answers who presses Start.
const REFUSALS = [
  {
    when: "the player is not in the lobby",
    arrange: () => newcomer(),
    status: 404,
    body: () => ({ message: "Lobby not found" })
  },
  {
    when: "a guest presses it, naming no banned player to them",
    arrange: async ({ players: [host, guest] }) => {
      await ban(host);
      return guest;
    },
    status: 403,
    body: () => ({ message: "Only host can start the game." })
  },
  {
    when: "a player is banned from playing",
    arrange: async ({ players: [host, guest] }) => {
      await ban(guest);
      return host;
    },
    status: 403,
    body: ({ players: [, guest] }) => ({
      message: "One or more players are banned from playing.",
      bannedPlayers: [guest.username]
    })
  },
  {
    when: "fewer than half the players are ready",
    members: 3,
    arrange: async (lobby) => {
      const [host, second, third] = lobby.players;
      await unready(lobby, second, third);
      return host;
    },
    status: 403,
    body: () => ({ message: "At least 50% must be ready to start." })
  },
  {
    when: "a multiplayer lobby holds one player",
    members: 1,
    arrange: ({ host }) => host,
    status: 403,
    body: () => ({
      message: "You can't start a multiplayer game with only 1 player."
    })
  },
  {
    when: "one question is available",
    arrange: async ({ host }) => {
      await keepQuestions(1);
      return host;
    },
    status: 409,
    body: () => ({
      message: "Error starting lobby. There is only 1 question available. "
    })
  },
  {
    when: "two questions are available",
    arrange: async ({ host }) => {
      await keepQuestions(2);
      return host;
    },
    status: 409,
    body: () => ({
      message: "Error starting lobby. There are only 2 questions available. "
    })
  }
];

describe("refusing to start a match", () => {
  it.each(REFUSALS)(
    "answers $status when $when",
    async ({ members = 2, arrange, status, body }) => {
      const lobby = await createLobby({ members });
      const starter = await arrange(lobby);

      const res = await request
        .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
        .set("Cookie", starter.cookie)
        .send({});

      expect(res.status).toBe(status);
      expect(res.body).toEqual(body(lobby));
      expect((await lobby.document()).gameState.phase).toBe("LOBBY");
    }
  );
});

describe("joining a lobby whose match has started", () => {
  it("refuses a join request with 409", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const late = await newcomer();

    const res = await requestJoin(lobby, late);

    expect(res.status).toBe(409);
    expect(res.body).toEqual(STARTED);
    expect((await lobby.document()).joinRequests ?? {}).toEqual({});
  });

  it("refuses to approve a request made before the start, and adds no player", async () => {
    const lobby = await createLobby({ members: 2 });
    const late = await newcomer();
    expect((await requestJoin(lobby, late)).status).toBe(200);
    await lobby.start();

    const res = await approve(lobby, late);

    expect(res.status).toBe(409);
    expect(res.body).toEqual(STARTED);
    const stored = await lobby.document();
    expect(Object.keys(stored.players).sort()).toEqual(
      lobby.players.map((p) => p.username).sort()
    );
    expect(stored.gameState.playerStates[late.username]).toBeUndefined();
  });

  it("answers a member who asks to join their own lobby without storing a request", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, guest] = lobby.players;

    const res = await requestJoin(lobby, guest);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Already in lobby." });
    expect((await lobby.document()).joinRequests ?? {}).toEqual({});
  });

  it("still approves a request while the lobby is waiting", async () => {
    const lobby = await createLobby({ members: 2 });
    const joiner = await newcomer();
    await requestJoin(lobby, joiner);

    const res = await approve(lobby, joiner);

    expect(res.status).toBe(200);
    expect((await lobby.document()).players[joiner.username]).toBeDefined();
  });
});

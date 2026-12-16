import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { socketFake } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { playToTheLastAdvance } from "./helpers/finishedMatch.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

const act = (method, lobby, action, player, body = {}) =>
  request[method](`/api/lobby/${action}/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

const start = (lobby) => act("post", lobby, "startlobby", lobby.host);

// A signed-in player who is not in any lobby.
async function outsider() {
  const { username } = await createUser();
  return { username, cookie: await loginAs(request, { username }) };
}

const stateOf = async (lobby) => (await lobby.document()).gameState;

describe("starting a match", () => {
  it("answers 200 to one of two parallel starts and 409 to the other", async () => {
    const lobby = await createLobby({ members: 2 });

    const responses = await concurrently(2, () => start(lobby));

    expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 1 });
  });

  it("is a POST: a GET changes nothing", async () => {
    const lobby = await createLobby({ members: 2 });

    const res = await act("get", lobby, "startlobby", lobby.host);

    expect(res.status).toBe(404);
    expect((await stateOf(lobby)).phase).toBe("LOBBY");
  });

  it("opens round 1 with the questions drawn once and the roster frozen", async () => {
    const lobby = await createLobby({ members: 2 });

    await lobby.start();

    const stored = await lobby.document();
    expect(stored.status).toBe("in-progress");
    expect(stored.gameState).toMatchObject({
      phase: "OPEN",
      round: 1,
      currentQuestion: 1,
      answerRevealed: false,
      roster: lobby.players.map((player) => player.username)
    });
    expect(stored.gameState.questionIds).toHaveLength(3);
  });
});

describe("the phases of a match", () => {
  it("follow the round and count every write in gameState.v", async () => {
    const lobby = await createLobby({ members: 1, type: "solo-classic" });
    const [player] = lobby.players;
    const seen = [];
    const note = async () => seen.push(await stateOf(lobby));

    await lobby.start();
    await note();
    await lobby.submit(player, await lobby.correctOption());
    await lobby.lock(player);
    await note();
    await lobby.advance(player);
    await note();

    expect(seen.map(({ phase, round }) => [phase, round])).toEqual([
      ["OPEN", 1],
      ["CLOSED", 1],
      ["OPEN", 2]
    ]);
    expect(seen[1].answerRevealed).toBe(true);
    expect(seen[2]).toMatchObject({ answerRevealed: false, answers: {} });
    expect(seen[1].v).toBeGreaterThan(seen[0].v);
    expect(seen[2].v).toBeGreaterThan(seen[1].v);
  });

  it("refuses to advance a round that is still open", async () => {
    const lobby = await createLobby({ members: 1, type: "solo-classic" });
    await lobby.start();

    const res = await lobby.advance(lobby.players[0]);

    expect(res.status).toBe(409);
    expect(await stateOf(lobby)).toMatchObject({ phase: "OPEN", round: 1 });
  });

  it("returns to the waiting lobby after the last round with the members' fresh states", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    await playToTheLastAdvance(lobby, lobby.players, {});

    await lobby.advance(host);
    await lobby.advance(guest);

    const stored = await lobby.document();
    expect(stored.status).toBe("waiting");
    expect(stored.gameState).toMatchObject({
      phase: "LOBBY",
      round: 0,
      currentQuestion: 0,
      answers: {},
      questionIds: []
    });
    expect(stored.gameState).not.toHaveProperty("roster");
    expect(Object.keys(stored.gameState.playerStates).sort()).toEqual(
      [host.username, guest.username].sort()
    );
    expect(stored.gameState.playerStates[host.username].score).toBe(0);
  });
});

describe("changes to a lobby that has started", () => {
  it("refuses a settings change in the middle of a match with 409", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const before = (await lobby.document()).gameSettings;

    const res = await act("post", lobby, "updateSettings", lobby.host, {
      gameSettings: { ...before, numQuestions: 4 }
    });

    expect(res.status).toBe(409);
    expect((await lobby.document()).gameSettings).toEqual(before);
  });

  it("refuses to kick a player after the final reveal and keeps their result", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    await playToTheLastAdvance(lobby, lobby.players, {});
    expect((await stateOf(lobby)).phase).toBe("CLOSED");

    const res = await act("post", lobby, "kick", host, {
      usernameToKick: guest.username
    });

    expect(res.status).toBe(409);
    const stored = await lobby.document();
    expect(stored.players).toHaveProperty(guest.username);
    expect(stored.gameState.playerStates[guest.username].score).toBeGreaterThan(
      0
    );
  });

  it("refuses to approve a request after the start and adds nobody", async () => {
    const lobby = await createLobby({ members: 2 });
    const late = await outsider();
    await act("post", lobby, "requestjoin", late);
    await lobby.start();

    const res = await act("post", lobby, "approve", lobby.host, {
      usernameToApprove: late.username
    });

    expect(res.status).toBe(409);
    expect((await lobby.document()).players).not.toHaveProperty(late.username);
  });

  it("refuses a join request after the start", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const late = await outsider();

    const res = await act("post", lobby, "requestjoin", late);

    expect(res.status).toBe(409);
    expect((await lobby.document()).joinRequests ?? {}).toEqual({});
  });
});

describe("joining a lobby", () => {
  it("does not turn a member who reopens the invite link into a request", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, guest] = lobby.players;

    const res = await act("post", lobby, "requestjoin", guest);

    expect(res.body.message).toBe("Already in lobby.");
    expect((await lobby.document()).joinRequests ?? {}).toEqual({});
  });

  it("holds at most 10 players", async () => {
    const lobby = await createLobby({ members: 10 });
    const extra = await outsider();
    await act("post", lobby, "requestjoin", extra);

    const res = await act("post", lobby, "approve", lobby.host, {
      usernameToApprove: extra.username
    });

    expect(res.status).toBe(409);
    expect(Object.keys((await lobby.document()).players)).toHaveLength(10);
  });
});

describe("leaving a lobby", () => {
  it("removes the player's state from a waiting lobby", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, guest] = lobby.players;

    await act("post", lobby, "leave", guest);

    const stored = await lobby.document();
    expect(stored.players).not.toHaveProperty(guest.username);
    expect(stored.gameState.playerStates).not.toHaveProperty(guest.username);
  });

  it("deletes the lobby with its last player", async () => {
    const lobby = await createLobby({ members: 1, type: "solo-classic" });

    const res = await act("post", lobby, "leave", lobby.host);

    expect(res.status).toBe(200);
    expect(await Lobby.countDocuments({ lobbyId: lobby.lobbyId })).toBe(0);
  });

  it("leaves no lobby behind when the last two players leave together", async () => {
    const lobby = await createLobby({ members: 2 });

    const responses = await concurrently(2, (i) =>
      act("post", lobby, "leave", lobby.players[i])
    );

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(await Lobby.countDocuments({ lobbyId: lobby.lobbyId })).toBe(0);
  });
});

describe("players during a match", () => {
  it("marks the player absent in a match and keeps their results", async () => {
    const lobby = await createLobby({ members: 3, type: "coop-classic" });
    const [host, guest] = lobby.players;
    await lobby.start();
    await lobby.submit(host, await lobby.correctOption());

    await act("post", lobby, "leave", guest);

    const stored = await lobby.document();
    expect(stored.players).not.toHaveProperty(guest.username);
    expect(stored.gameState.playerStates[guest.username]).toMatchObject({
      absent: true,
      score: 0
    });
    expect(stored.gameState.roster).toContain(guest.username);
  });

  it("takes a player who left a match out of the game, with no power-up spent", async () => {
    const lobby = await createLobby({ members: 3, type: "coop-classic" });
    const [, guest] = lobby.players;
    await lobby.start();
    await Profile.updateOne(
      { username: guest.username },
      { $set: { "powerups.addTimes": 1 } }
    );
    await act("post", lobby, "leave", guest);

    const res = await act("post", lobby, "use-powerup", guest, {
      powerupName: "Add Time"
    });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Player not in game." });
    const profile = await Profile.findOne({ username: guest.username });
    expect(profile.powerups.addTimes).toBe(1);
  });

  it("answers 409 to a power-up whose round ended before it was applied", async () => {
    const lobby = await createLobby({ members: 2 });
    const [player] = lobby.players;
    await lobby.start();
    await Profile.updateOne(
      { username: player.username },
      { $set: { "powerups.doublePoints": 1 } }
    );
    interleave("findOneAndUpdate", {
      matches: (filter) => filter.lobbyId === lobby.lobbyId,
      during: () =>
        Lobby.collection.updateOne(
          { lobbyId: lobby.lobbyId },
          { $set: { "gameState.phase": "CLOSED" } }
        )
    });

    const res = await act("post", lobby, "use-powerup", player, {
      powerupName: "Double Points"
    });

    expect(res.status).toBe(409);
    const { playerStates } = await stateOf(lobby);
    expect(playerStates[player.username].powerups["Double Points"]).toBe(false);
  });
});

describe("creating a lobby twice", () => {
  it("answers 409 to the create that loses to a create by the same host", async () => {
    const host = await outsider();
    const create = () =>
      request
        .post("/api/lobby/create")
        .set("Cookie", host.cookie)
        .send({ gameType: "solo-classic" });
    await createLobby({ members: 1 }); // stores the questions a lobby needs
    interleave("insertOne", { matches: () => true, during: create });

    const first = await create();

    expect(first.status).toBe(409);
    expect(await Lobby.countDocuments({ host: host.username })).toBe(1);
  });

  it.each(["/api/lobby/create", "/api/knowledgelobby/create"])(
    "answers 409 to a later create on %s by a host who has a lobby",
    async (path) => {
      const lobby = await createLobby({ members: 1, type: "solo-classic" });
      const gameType = path.includes("knowledge")
        ? "solo-knowledge"
        : "solo-classic";

      const res = await request
        .post(path)
        .set("Cookie", lobby.host.cookie)
        .send({ gameType });

      expect(res.status).toBe(409);
    }
  );
});

describe("ready changes", () => {
  it("emit the lobby as that change left it", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;
    socketFake.reset();

    await concurrently(2, (i) => act("post", lobby, "ready", lobby.players[i]));

    const emits = socketFake.emitted
      .filter((entry) => entry.event === "updateUsers")
      .map((entry) =>
        [host, guest].map((p) => entry.payload.players[p.username].ready)
      );
    // Everyone started ready and each toggle switches its player off: a frame showing both still
    // ready is a read from before the write, and the later write's frame shows both off.
    expect(emits).toHaveLength(2);
    expect(emits).not.toContainEqual([true, true]);
    expect(emits).toContainEqual([false, false]);
  });
});

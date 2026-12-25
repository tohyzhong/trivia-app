import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { socketFake } from "./helpers/fakes.js";
import { ROUNDS, playToTheLastAdvance } from "./helpers/finishedMatch.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, guestSession, loginAs } from "./helpers/users.js";

// What another player sees beside a name.
const VETERAN = {
  progress: { level: 12, xp: 5, prestige: 3, v: 1 },
  cosmetics: { equipped: { title: "level-10" } }
};
const VETERAN_BADGE = {
  level: 12,
  prestige: 3,
  equipped: { title: "level-10" }
};
const NEWCOMER_BADGE = { level: 1, prestige: 0, equipped: {} };

const lobbyOf = (lobbyId) => Lobby.collection.findOne({ lobbyId });

async function signedIn(profile) {
  const { username } = await createUser({ profile });
  return { username, cookie: await loginAs(request, { username }) };
}

const post = (player, path, body = {}) =>
  request.post(path).set("Cookie", player.cookie).send(body);

/** A versus lobby `host` created and `guest` has asked to join. */
async function askedLobby(host, guest) {
  // The lobby route needs a category to start on, which the builder seeds.
  await createLobby({ members: 1, type: "versus-classic" });
  const created = await post(host, "/api/lobby/create", {
    gameType: "versus-classic",
    player: host.username
  });
  const { lobbyId } = created.body;
  await post(guest, `/api/lobby/requestjoin/${lobbyId}`);
  return lobbyId;
}

describe("a guest's seat", () => {
  it("carries no badge: a guest has no level", async () => {
    await createLobby({ members: 1, type: "solo-classic" });
    const guest = await guestSession(request);

    const { body } = await request
      .post("/api/lobby/create")
      .set("Cookie", guest.cookie)
      .send({ gameType: "solo-classic", player: guest.username });
    const { players } = await lobbyOf(body.lobbyId);

    expect(players[guest.username]).toEqual({
      ready: false,
      profilePicture: ""
    });
  });
});

describe("the badge in a waiting lobby", () => {
  it("is the host's own from the moment the lobby is created", async () => {
    const host = await signedIn(VETERAN);
    const lobbyId = await askedLobby(host, await signedIn());

    const { players } = await lobbyOf(lobbyId);

    expect(players[host.username]).toEqual({
      ready: false,
      profilePicture: "",
      ...VETERAN_BADGE
    });
  });

  it.each([
    ["an account with a badge", VETERAN, VETERAN_BADGE],
    ["an account that never played", undefined, NEWCOMER_BADGE]
  ])(
    "shows %s to the room as soon as the host approves",
    async (_, profile, badge) => {
      const host = await signedIn();
      const guest = await signedIn(profile);
      const lobbyId = await askedLobby(host, guest);
      socketFake.reset();

      await post(host, `/api/lobby/approve/${lobbyId}`, {
        usernameToApprove: guest.username
      });

      const [frame] = socketFake.emitted.filter(
        ({ event }) => event === "updateUsers"
      );
      expect(frame.payload.players[guest.username]).toEqual({
        ready: false,
        profilePicture: "",
        ...badge
      });
    }
  );
});

describe("the badge after a match", () => {
  const setProgress = ({ username }, progress) =>
    Profile.collection.updateOne({ username }, { $set: { progress } });

  async function finish(lobby, stayers, afterStart) {
    await playToTheLastAdvance(lobby, stayers, {}, afterStart);
    for (const player of stayers) await lobby.advance(player);
    const after = await lobby.document();
    expect(after.gameState.phase).toBe("LOBBY");
    return after;
  }

  // Three right answers of three pay 6 to finish, 15 for them and 50 for the day's first match:
  // 90 + 71 passes the 100 of level 1.
  it("shows the level a player reached in it", async () => {
    const lobby = await createLobby({
      members: 2,
      settings: { numQuestions: ROUNDS }
    });
    const [climber, other] = lobby.players;
    await setProgress(climber, { level: 1, xp: 90, prestige: 0, v: 1 });

    const { players } = await finish(lobby, lobby.players);

    expect(players[climber.username]).toMatchObject({ level: 2 });
    expect(players[other.username]).toMatchObject({
      ready: false,
      ...NEWCOMER_BADGE
    });
  });

  // A running match does not change what a member shows: its end does.
  it("takes a prestige of a member at its end, not while it runs", async () => {
    const lobby = await createLobby({
      members: 2,
      settings: { numQuestions: ROUNDS }
    });
    const [climber] = lobby.players;
    await setProgress(climber, { level: 50, xp: 0, prestige: 0, v: 1 });

    const { players } = await finish(lobby, lobby.players, async () => {
      const res = await post(climber, "/api/profile/prestige");
      expect(res.status).toBe(200);
      const running = await lobby.document();
      expect(running.players[climber.username].prestige).not.toBe(1);
    });

    expect(players[climber.username]).toMatchObject({ prestige: 1 });
  });

  // The leaver is still on the roster, so the settlement pays them and returns their badge.
  it("never puts back a player who left during it", async () => {
    const lobby = await createLobby({
      members: 3,
      settings: { numQuestions: ROUNDS }
    });
    const [host, second, leaver] = lobby.players;

    const { players } = await finish(lobby, [host, second], async () => {
      await lobby.leave(leaver);
      // A member cannot be kicked from a running match: only leaving removes one.
      const kick = await post(host, `/api/lobby/kick/${lobby.lobbyId}`, {
        usernameToKick: second.username
      });
      expect(kick.status).toBe(409);
    });

    expect(Object.keys(players).sort()).toEqual(
      [host.username, second.username].sort()
    );
    const paid = await Profile.collection.findOne({
      username: leaver.username
    });
    expect(paid.settledKeys).toHaveLength(1);
    const own = await post(leaver, "/api/lobby/create", {
      gameType: "versus-classic",
      player: leaver.username
    });
    expect(own.status).toBe(201);
  });
});

describe("the badge on the leaderboard", () => {
  const board = (player) =>
    request
      .get(
        "/api/leaderboard/stats?gameFormat=classic&mode=overall&category=overall"
      )
      .set("Cookie", player.cookie);

  it.each([
    ["an account with a badge", VETERAN, VETERAN_BADGE],
    ["an account with none", {}, NEWCOMER_BADGE]
  ])("is in the row of %s", async (_, profile, badge) => {
    const player = await signedIn({
      ...profile,
      leaderboardStats: {
        classic: { overall: { overall: { correct: 3, total: 4 } } }
      }
    });

    const res = await board(player);

    // Every key of a row: one more would be shown to every visitor.
    expect(res.body).toEqual([
      {
        username: player.username,
        profilePicture: "",
        ...badge,
        correctAnswer: 3,
        totalAnswer: 4,
        rank: 1,
        wonMatches: 0,
        totalMatches: 0,
        score: 0
      }
    ]);
  });
});

import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import { PHASE } from "../game/transition.js";
import { socketFake } from "./helpers/fakes.js";
import { profileOf } from "./helpers/finishedMatch.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { staffRequest } from "./helpers/moderation.js";
import { fixtures } from "./helpers/users.js";

const ban = ({ username }, unban = false) =>
  staffRequest("post", "/api/profile/ban", fixtures.admin.cookie, {
    bannedUser: username,
    reason: "Cheating",
    unban
  });

const markBanned = ({ username }) =>
  User.updateOne({ username }, { gameBan: true });

const lastEmit = (lobby, event) =>
  socketFake.emitted.findLast(
    (frame) => frame.room === lobby.lobbyId && frame.event === event
  )?.payload;

// The player is off the roster, their tabs left the room, and the room was told as for a leave.
async function expectGone(lobby, { username }) {
  const stored = await lobby.document();
  expect(stored.players).not.toHaveProperty(username);
  expect(stored.chatMessages.map((m) => m.message)).toContain(
    `${username} has left.`
  );
  expect(lastEmit(lobby, "updateUsers").players).not.toHaveProperty(username);
  expect(socketFake.roomOps).toContainEqual({
    op: "socketsLeave",
    room: `user:${username}`,
    target: lobby.lobbyId
  });
  return stored;
}

describe("a game ban and the lobby the player is in", () => {
  it("removes a guest from a waiting lobby", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;

    expect((await ban(guest)).status).toBe(200);

    const stored = await expectGone(lobby, guest);
    expect(stored.host).toBe(host.username);
    expect(stored.gameState.playerStates).not.toHaveProperty(guest.username);
  });

  it("passes the host role on when the host of a waiting lobby is banned", async () => {
    const lobby = await createLobby({ members: 3 });
    const [host, ...others] = lobby.players;

    expect((await ban(host)).status).toBe(200);

    const stored = await expectGone(lobby, host);
    expect(others.map((p) => p.username)).toContain(stored.host);
    expect(lastEmit(lobby, "updateUsers").host).toBe(stored.host);
  });

  it("deletes a solo lobby with its only player", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });

    expect((await ban(lobby.host)).status).toBe(200);

    expect(await lobby.document()).toBeNull();
  });

  it("continues a running match without the player, and settles it for the others alone", async () => {
    const lobby = await createLobby({ members: 3 });
    const [host, cheat, other] = lobby.players;
    const stayers = [host, other];
    await lobby.start();
    for (const player of stayers) await lobby.answerAndLock(player);

    expect((await ban(cheat)).status).toBe(200);

    // The round was waiting for the banned player alone.
    const stored = await expectGone(lobby, cheat);
    expect(stored.gameState.phase).toBe(PHASE.CLOSED);
    expect(stored.gameState.playerStates[cheat.username].absent).toBe(true);
    for (let round = 2; round <= 3; round++) {
      for (const player of stayers) await lobby.advance(player);
      for (const player of stayers) await lobby.answerAndLock(player);
    }
    const score = (player) => `gameState.playerStates.${player.username}.score`;
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { [score(host)]: 300, [score(cheat)]: 900, [score(other)]: 100 } }
    );
    for (const player of stayers) await lobby.advance(player);

    // 100 points buy a coin. The higher score of the two who stayed places first.
    const [first, second, banned] = await Promise.all(
      [host, other, cheat].map(profileOf)
    );
    expect([first.currency, first.matchHistory[0].state]).toEqual([3, "1st"]);
    expect([second.currency, second.matchHistory[0].state]).toEqual([1, "2nd"]);
    expect([banned.currency, banned.matchHistory]).toEqual([0, []]);
  });

  it.each([
    ["before the answer is stored", "versus-classic", 2, false, 404],
    ["after the answer is stored", "versus-classic", 2, true, 200],
    ["before a solo answer is stored", "solo-classic", 1, false, 404]
  ])(
    "takes the player out when the ban lands %s",
    async (_, type, members, after, answerStatus) => {
      const lobby = await createLobby({ type, members });
      const player = lobby.players.at(-1);
      await lobby.start();
      let banned;
      interleave("findOneAndUpdate", {
        matches: (_filter, update) =>
          Boolean(update.$set?.[`gameState.answers.${player.username}`]),
        during: async () => {
          banned = await ban(player);
        },
        after
      });

      const answer = await lobby.submit(player, 1);

      expect([banned.status, answer.status]).toEqual([200, answerStatus]);
      const stored = await lobby.document();
      expect(stored?.players ?? {}).not.toHaveProperty(player.username);
    }
  );

  it("removes a banned player still in a lobby when the ban is sent again", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, guest] = lobby.players;
    await markBanned(guest);

    const res = await ban(guest);

    expect(res.status).toBe(400);
    await expectGone(lobby, guest);
  });

  it("leaves the lobbies alone on an unban", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, guest] = lobby.players;
    await markBanned(guest);

    expect((await ban(guest, true)).status).toBe(200);

    expect((await lobby.document()).players).toHaveProperty(guest.username);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { socketFake } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const joined = (username, lobbyId) => ({
  op: "socketsJoin",
  room: `user:${username}`,
  target: lobbyId
});
const left = (username, lobbyId) => ({
  op: "socketsLeave",
  room: `user:${username}`,
  target: lobbyId
});
const sentTo = (username, event, payload) =>
  socketFake.emitted.some(
    (e) =>
      e.room === `user:${username}` &&
      e.event === event &&
      e.payload === payload
  );

describe("lobby rooms follow lobby membership", () => {
  it.each(["versus-classic", "versus-knowledge"])(
    "puts the creator of a %s lobby in its room",
    async (type) => {
      const { lobbyId, host } = await createLobby({ type, members: 1 });

      expect(socketFake.roomOps).toContainEqual(joined(host.username, lobbyId));
    }
  );

  it("puts an approved player in the room and tells that player's sockets", async () => {
    const { lobbyId, players } = await createLobby({ members: 2 });
    const [, guest] = players;

    expect(socketFake.roomOps).toContainEqual(joined(guest.username, lobbyId));
    expect(sentTo(guest.username, "approveUser", lobbyId)).toBe(true);
  });

  it("puts a player who connects to the lobby in its room", async () => {
    const { lobbyId, players } = await createLobby({ members: 2 });
    const [, guest] = players;
    socketFake.reset();

    const res = await request
      .post(`/api/lobby/connect/${lobbyId}`)
      .set("Cookie", guest.cookie);

    expect(res.status).toBe(200);
    expect(socketFake.roomOps).toEqual([joined(guest.username, lobbyId)]);
  });

  it("does not put a stranger who tries to connect in the room", async () => {
    const { lobbyId } = await createLobby({ members: 2 });
    const stranger = await createUser();
    socketFake.reset();

    const res = await request
      .post(`/api/lobby/connect/${lobbyId}`)
      .set("Cookie", stranger.cookie);

    expect(res.status).toBe(403);
    expect(socketFake.roomOps).toEqual([]);
  });

  describe("when the membership recheck after a join fails", () => {
    // Fails the read that rechecks one player's membership in one lobby, nothing else.
    const failRecheck = (lobbyId, username) => {
      const real = Lobby.collection.findOne.bind(Lobby.collection);
      vi.spyOn(Lobby.collection, "findOne").mockImplementation(
        (filter, ...rest) =>
          filter.lobbyId === lobbyId && `players.${username}` in filter
            ? Promise.reject(new Error("recheck failed"))
            : real(filter, ...rest)
      );
      vi.spyOn(console, "error").mockImplementation(() => {});
    };

    afterEach(() => vi.restoreAllMocks());

    it("takes the player back out of the room, logs, and still answers the connect", async () => {
      const { lobbyId, players } = await createLobby({ members: 2 });
      const [, guest] = players;
      socketFake.reset();
      failRecheck(lobbyId, guest.username);

      const res = await request
        .post(`/api/lobby/connect/${lobbyId}`)
        .set("Cookie", guest.cookie);

      expect(res.status).toBe(200);
      expect(socketFake.roomOps).toEqual([
        joined(guest.username, lobbyId),
        left(guest.username, lobbyId)
      ]);
      expect(console.error).toHaveBeenCalledWith(
        expect.any(String),
        guest.username,
        lobbyId,
        expect.any(Error)
      );
    });

    it("still stores the approval and tells the approved player", async () => {
      const { lobbyId, host } = await createLobby({ members: 1 });
      const requester = await createUser();
      await request
        .post(`/api/lobby/requestjoin/${lobbyId}`)
        .set("Cookie", requester.cookie);
      socketFake.reset();
      failRecheck(lobbyId, requester.username);

      const res = await request
        .post(`/api/lobby/approve/${lobbyId}`)
        .set("Cookie", host.cookie)
        .send({
          usernameToApprove: requester.username,
          gameType: "versus-classic"
        });

      expect(res.status).toBe(200);
      expect(sentTo(requester.username, "approveUser", lobbyId)).toBe(true);
      expect(socketFake.roomOps).toContainEqual(
        left(requester.username, lobbyId)
      );
    });
  });

  it("takes a kicked player out of the room and tells that player's sockets", async () => {
    const { lobbyId, host, players } = await createLobby({ members: 2 });
    const [, guest] = players;
    socketFake.reset();

    const res = await request
      .post(`/api/lobby/kick/${lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ usernameToKick: guest.username, isRejection: false });

    expect(res.status).toBe(200);
    expect(socketFake.roomOps).toEqual([left(guest.username, lobbyId)]);
    expect(sentTo(guest.username, "kickUser", lobbyId)).toBe(true);
  });

  it("answers a rejected join request on the requester's user room", async () => {
    const { lobbyId, host } = await createLobby({ members: 1 });
    const requester = await createUser();
    await request
      .post(`/api/lobby/requestjoin/${lobbyId}`)
      .set("Cookie", requester.cookie);
    socketFake.reset();

    const res = await request
      .post(`/api/lobby/kick/${lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ usernameToKick: requester.username, isRejection: true });

    expect(res.status).toBe(200);
    expect(sentTo(requester.username, "rejectUser", lobbyId)).toBe(true);
    expect(socketFake.roomOps).toEqual([left(requester.username, lobbyId)]);
  });

  it("takes a player who leaves out of the room", async () => {
    const { lobbyId, players } = await createLobby({ members: 2 });
    const [, guest] = players;
    socketFake.reset();

    const res = await request
      .post(`/api/lobby/leave/${lobbyId}`)
      .set("Cookie", guest.cookie);

    expect(res.status).toBe(200);
    expect(socketFake.roomOps).toEqual([left(guest.username, lobbyId)]);
  });

  it("takes the last player out of the room when the lobby goes", async () => {
    const { lobbyId, host } = await createLobby({ members: 1 });
    socketFake.reset();

    await request
      .post(`/api/lobby/leave/${lobbyId}`)
      .set("Cookie", host.cookie);

    expect(socketFake.roomOps).toEqual([left(host.username, lobbyId)]);
  });
});

const framesTo = (lobbyId, event) =>
  socketFake.emitted
    .filter((e) => e.room === lobbyId && e.event === event)
    .map((e) => e.payload);

const hostAction = (lobby, action, body) =>
  request
    .post(`/api/lobby/${action}/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie)
    .send(body);

function expectRoomTold(lobbyId, { host, members, line }) {
  expect(framesTo(lobbyId, "updateUsers")).toHaveLength(1);
  expect(framesTo(lobbyId, "updateChat")).toHaveLength(1);
  const [users] = framesTo(lobbyId, "updateUsers");
  const [chat] = framesTo(lobbyId, "updateChat");
  expect(users.host).toBe(host);
  expect(Object.keys(users.players).sort()).toEqual([...members].sort());
  expect(chat.chatMessages.at(-1).message).toBe(line);
}

describe("a host's change to the members reaches the lobby room", () => {
  it("with the new player and the approval line after an approval", async () => {
    const lobby = await createLobby({ members: 1 });
    const host = lobby.host.username;
    const applicant = await createUser();
    await request
      .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
      .set("Cookie", applicant.cookie)
      .send({});
    socketFake.reset();

    const res = await hostAction(lobby, "approve", {
      usernameToApprove: applicant.username
    });

    expect(res.status).toBe(200);
    expectRoomTold(lobby.lobbyId, {
      host,
      members: [host, applicant.username],
      line: `${host} has approved the join request of ${applicant.username}.`
    });
  });

  it("without the removed player and with the kick line after a kick", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players.map((p) => p.username);
    socketFake.reset();

    const res = await hostAction(lobby, "kick", { usernameToKick: guest });

    expect(res.status).toBe(200);
    expectRoomTold(lobby.lobbyId, {
      host,
      members: [host],
      line: `${host} has kicked ${guest} from the lobby.`
    });
  });
});

import { describe, expect, it } from "vitest";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

// A request from an account that has not played yet.
const NEW_REQUEST = {
  profilePicture: "",
  level: 1,
  prestige: 0,
  equipped: {}
};
const joinRequestFrames = () =>
  socketFake.emitted.filter((entry) => entry.event === "updateJoinRequests");

async function askToJoin(lobby) {
  const applicant = await createUser();
  const asked = await request
    .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
    .set("Cookie", applicant.cookie)
    .send({});
  expect(asked.status).toBe(200);
  return applicant;
}

async function lobbyWithRequest(members = 1) {
  const lobby = await createLobby({ members, type: "versus-classic" });
  return { lobby, applicant: await askToJoin(lobby) };
}

describe("join request frames", () => {
  it("tell the lobby room the pending requests after a request", async () => {
    const lobby = await createLobby({ members: 1, type: "versus-classic" });
    const applicant = await createUser();
    socketFake.reset();

    await request
      .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
      .set("Cookie", applicant.cookie)
      .send({});

    expect(joinRequestFrames()).toEqual([
      {
        room: lobby.lobbyId,
        event: "updateJoinRequests",
        payload: { [applicant.username]: NEW_REQUEST }
      }
    ]);
  });

  it.each([
    ["approve", "approve", { usernameToApprove: "" }],
    ["reject", "kick", { usernameToKick: "", isRejection: true }]
  ])(
    "tell the lobby room no request is left after a host's %s",
    async (_, action, body) => {
      const { lobby, applicant } = await lobbyWithRequest();
      const [field] = Object.keys(body);
      socketFake.reset();

      const res = await request
        .post(`/api/lobby/${action}/${lobby.lobbyId}`)
        .set("Cookie", lobby.host.cookie)
        .send({ ...body, [field]: applicant.username });

      expect(res.status).toBe(200);
      expect(joinRequestFrames()).toEqual([
        { room: lobby.lobbyId, event: "updateJoinRequests", payload: {} }
      ]);
    }
  );
});

const withdraw = (lobby, who, body = {}) =>
  request
    .post(`/api/lobby/withdraw/${lobby.lobbyId}`)
    .set("Cookie", who.cookie)
    .send(body);

const pendingNames = async (lobby) =>
  Object.keys((await lobby.document()).joinRequests ?? {});

describe("withdrawing a join request", () => {
  it("removes the caller's own request and tells the lobby room", async () => {
    const { lobby, applicant } = await lobbyWithRequest();
    socketFake.reset();

    const res = await withdraw(lobby, applicant);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Join request withdrawn." });
    expect(await pendingNames(lobby)).toEqual([]);
    expect(joinRequestFrames()).toEqual([
      { room: lobby.lobbyId, event: "updateJoinRequests", payload: {} }
    ]);
  });

  it.each([
    ["another player", async () => createUser()],
    ["the host", async (lobby) => lobby.host]
  ])("leaves the request alone when %s calls it", async (_label, caller) => {
    const { lobby, applicant } = await lobbyWithRequest();
    const who = await caller(lobby);
    socketFake.reset();

    const res = await withdraw(lobby, who, { username: applicant.username });

    expect(res.status).toBe(200);
    expect(await pendingNames(lobby)).toEqual([applicant.username]);
    expect(joinRequestFrames()).toEqual([]);
  });

  it("keeps the other applicant's request, in the lobby and in the room's list", async () => {
    const { lobby, applicant } = await lobbyWithRequest();
    const other = await askToJoin(lobby);
    socketFake.reset();

    const res = await withdraw(lobby, applicant);

    expect(res.status).toBe(200);
    expect(await pendingNames(lobby)).toEqual([other.username]);
    expect(joinRequestFrames()).toEqual([
      {
        room: lobby.lobbyId,
        event: "updateJoinRequests",
        payload: { [other.username]: NEW_REQUEST }
      }
    ]);
  });

  it("removes a request left over in a running match without moving the match's write counter", async () => {
    const { lobby, applicant } = await lobbyWithRequest(2);
    await lobby.start();
    const { gameState } = await lobby.document();
    expect(await pendingNames(lobby)).toEqual([applicant.username]);

    const res = await withdraw(lobby, applicant);

    expect(res.status).toBe(200);
    expect(await pendingNames(lobby)).toEqual([]);
    expect((await lobby.document()).gameState.v).toBe(gameState.v);
  });

  it("answers 404 for a lobby that does not exist", async () => {
    await createLobby({ members: 1, type: "versus-classic" });

    const res = await withdraw(
      { lobbyId: "no-such-lobby" },
      await createUser()
    );

    expect(res.status).toBe(404);
  });
});

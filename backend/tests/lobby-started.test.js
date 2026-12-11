import { describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { createUser, loginAs } from "./helpers/users.js";
import { request } from "./helpers/testApp.js";

const STARTED = { message: "The match has already started." };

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

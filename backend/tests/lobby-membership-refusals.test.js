import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

const act = (lobby, action, player, body = {}) =>
  request
    .post(`/api/lobby/${action}/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send(body);

// A signed-in player who is in no lobby.
async function outsider() {
  const { username } = await createUser();
  return { username, cookie: await loginAs(request, { username }) };
}

// A match under way, stored before the lobby a test looks at: a refusal that looks at some other
// lobby instead of the one asked about says "started" for it.
const runningLobbyFirst = async () => {
  const running = await createLobby({ members: 2 });
  await running.start();
};

const STARTED = { message: "The game has already started." };
const NOT_ALLOWED = { message: "Unauthorized or invalid request." };

describe("approving a join request", () => {
  it("says the lobby is full when a waiting lobby holds 10 players", async () => {
    await runningLobbyFirst();
    const lobby = await createLobby({ members: 10 });
    const extra = await outsider();
    await act(lobby, "requestjoin", extra);

    const res = await act(lobby, "approve", lobby.host, {
      usernameToApprove: extra.username
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "The lobby is full." });
  });

  it("answers 403 for a player who never asked, in a waiting lobby with room", async () => {
    await runningLobbyFirst();
    const lobby = await createLobby({ members: 2 });
    const stranger = await outsider();

    const res = await act(lobby, "approve", lobby.host, {
      usernameToApprove: stranger.username
    });

    expect(res.status).toBe(403);
    expect(res.body).toEqual(NOT_ALLOWED);
    expect(Object.keys((await lobby.document()).players)).toHaveLength(2);
  });
});

describe("kicking a player", () => {
  it("answers 403 to a player who is not the host, with the lobby kept whole", async () => {
    await runningLobbyFirst();
    const lobby = await createLobby({ members: 3 });
    const [host, guest, other] = lobby.players;

    const res = await act(lobby, "kick", guest, {
      usernameToKick: other.username
    });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: "Unauthorized or user not found." });
    expect(Object.keys((await lobby.document()).players).sort()).toEqual(
      [host, guest, other].map((p) => p.username).sort()
    );
  });

  it("answers 403 to the host for a player who is neither a member nor a requester", async () => {
    const lobby = await createLobby({ members: 2 });
    const stranger = await outsider();

    const res = await act(lobby, "kick", lobby.host, {
      usernameToKick: stranger.username
    });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: "Unauthorized or user not found." });
  });

  it("answers 409 with the started message to a kick after the start", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await act(lobby, "kick", lobby.host, {
      usernameToKick: lobby.players[1].username
    });

    expect(res.status).toBe(409);
    expect(res.body).toEqual(STARTED);
  });

  it("counts as lobby activity, so a lobby the host is tidying does not expire", async () => {
    const lobby = await createLobby({ members: 2 });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { lastActivity: new Date(0) } }
    );

    await act(lobby, "kick", lobby.host, {
      usernameToKick: lobby.players[1].username
    });

    const { lastActivity } = await lobby.document();
    expect(Date.now() - lastActivity.getTime()).toBeLessThan(60_000);
  });
});

describe("asking to join", () => {
  it.each([
    ["a lobby that does not exist", async () => "no-such-lobby"],
    [
      "a solo lobby",
      async () =>
        (await createLobby({ type: "solo-classic", members: 1 })).lobbyId
    ]
  ])("answers 404 for %s", async (_name, lobbyIdFor) => {
    await runningLobbyFirst();
    const lobbyId = await lobbyIdFor();
    const asker = await outsider();

    const res = await request
      .post(`/api/lobby/requestjoin/${lobbyId}`)
      .set("Cookie", asker.cookie)
      .send({ player: asker.username });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "No valid lobby found." });
  });
});

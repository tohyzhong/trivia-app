import { describe, expect, it } from "vitest";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { gif, jpeg, upload } from "./helpers/pictures.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

// Two files that stay different once cropped to a square: grey and red.
const GREY = [jpeg(8, 8), "image/jpeg"];
const RED = [gif(8, 8), "image/gif"];

const wear = async (player, [bytes, type]) =>
  (await upload("profile", player, bytes, type)).body.picture;

const open = () =>
  createLobby({ members: 2, settings: { publicVisible: true } });

const viewOf = async (lobby) => {
  const res = await request
    .post(`/api/lobby/connect/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie);
  return res.body.lobbyDetails;
};

const lastSent = (event) =>
  socketFake.emitted.filter((frame) => frame.event === event).at(-1).payload;

describe("a profile picture replaced while the player is in a lobby", () => {
  it("is the one the room, the lobby and the public list show", async () => {
    const lobby = await open();
    const { host } = lobby;
    const old = await wear(host, GREY);

    const current = await wear(host, RED);

    const view = await viewOf(lobby);
    const listed = await request
      .get("/api/lobby/public")
      .set("Cookie", host.cookie);
    expect([
      lastSent("updateUsers").players[host.username].profilePicture,
      view.players[host.username].profilePicture,
      listed.body.lobbies[0].players[host.username].profilePicture
    ]).toEqual([current, current, current]);
    expect((await request.get(current)).status).toBe(200);
    // nothing shows the old one any more
    expect((await request.get(old)).status).toBe(404);
  });

  it("is the one a pending join request carries, and the member it becomes", async () => {
    const lobby = await open();
    const asker = await createUser();
    await wear(asker, GREY);
    await request
      .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
      .set("Cookie", asker.cookie);

    const current = await wear(asker, RED);

    const told = lastSent("updateJoinRequests");
    expect(told[asker.username].profilePicture).toBe(current);
    await request
      .post(`/api/lobby/approve/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie)
      .send({ usernameToApprove: asker.username });
    const view = await viewOf(lobby);
    expect(view.players[asker.username].profilePicture).toBe(current);
  });

  it("is updated in every lobby the player has asked to join", async () => {
    const lobbies = [await open(), await open()];
    const asker = await createUser();
    await wear(asker, GREY);
    for (const lobby of lobbies) {
      await request
        .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
        .set("Cookie", asker.cookie);
    }

    const current = await wear(asker, RED);

    for (const lobby of lobbies) {
      const { joinRequests } = await viewOf(lobby);
      expect(joinRequests[asker.username].profilePicture).toBe(current);
    }
  });

  it("changes no lobby the player is not part of", async () => {
    const lobby = await open();
    const stranger = await createUser();
    const before = await lobby.document();

    await wear(stranger, RED);

    const after = await lobby.document();
    expect([after.players, after.joinRequests]).toEqual([
      before.players,
      before.joinRequests
    ]);
  });
});

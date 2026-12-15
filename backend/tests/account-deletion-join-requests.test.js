import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import User from "../models/User.js";
import { applyLink } from "./helpers/accountRequests.js";
import { socketFake } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

afterEach(() => vi.restoreAllMocks());

async function asksToJoin(lobby) {
  const asker = await createUser();
  const res = await request
    .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
    .set("Cookie", asker.cookie)
    .send({ player: asker.username });
  expect(res.status).toBe(200);
  return asker;
}

const deleteAccount = (user) =>
  applyLink(user, "delete-account", {}, "delete-account");

const pendingIn = async (lobby) =>
  Object.keys((await lobby.document()).joinRequests);

describe("a deleted account's pending join request", () => {
  it("is dropped from the lobby it asked, and only that lobby is told who still waits", async () => {
    const unrelated = await createLobby({ members: 1 });
    const bystander = await asksToJoin(unrelated);
    const asked = await createLobby({ members: 1 });
    const leaver = await asksToJoin(asked);
    const waiting = await asksToJoin(asked);
    socketFake.reset();

    expect((await deleteAccount(leaver)).status).toBe(200);

    expect(await pendingIn(asked)).toEqual([waiting.username]);
    expect(await pendingIn(unrelated)).toEqual([bystander.username]);
    const told = socketFake.emitted.filter(
      (frame) => frame.event === "updateJoinRequests"
    );
    expect(told.map((frame) => frame.room)).toEqual([asked.lobbyId]);
    expect(Object.keys(told[0].payload)).toEqual([waiting.username]);
  });

  it("does not stop the deletion when that lobby closes meanwhile", async () => {
    const lobby = await createLobby({ members: 1 });
    const leaver = await asksToJoin(lobby);
    interleave("findOneAndUpdate", {
      matches: (_, update) =>
        `joinRequests.${leaver.username}` in (update.$unset ?? {}),
      during: () => lobby.leave(lobby.host)
    });

    const res = await deleteAccount(leaver);

    expect(res.status).toBe(200);
    expect(await User.exists({ username: leaver.username })).toBeNull();
    expect(await Lobby.exists({ lobbyId: lobby.lobbyId })).toBeNull();
  });
});

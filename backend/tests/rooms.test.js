import { describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { socketFake } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const joined = (username, lobbyId) => ({
  op: "socketsJoin",
  room: `user:${username}`,
  target: lobbyId
});

describe("lobby rooms follow lobby membership", () => {
  it.each(["versus-classic", "versus-knowledge"])(
    "puts the creator of a %s lobby in its room",
    async (type) => {
      const { lobbyId, host } = await createLobby({ type, members: 1 });

      expect(socketFake.roomOps).toContainEqual(joined(host.username, lobbyId));
    }
  );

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
});

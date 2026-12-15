import { describe, expect, it } from "vitest";
import { resetLimits } from "../utils/limits.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const lastEmit = (lobby, event) =>
  socketFake.emitted.findLast(
    (frame) => frame.room === lobby.lobbyId && frame.event === event
  )?.payload;

describe("leaving a waiting lobby", () => {
  it("keeps the host when another player leaves, and tells the room who is left", async () => {
    const lobby = await createLobby({ members: 8 });
    const [host, ...guests] = lobby.players;
    const staying = [host.username, guests[5].username, guests[6].username];

    for (const guest of guests.slice(0, 5)) {
      socketFake.reset();
      expect((await lobby.leave(guest)).status).toBe(200);

      const stored = await lobby.document();
      expect(stored.host).toBe(host.username);
      expect(stored.players).not.toHaveProperty(guest.username);
      expect(stored.chatMessages.at(-1)).toMatchObject({
        sender: "System",
        message: `${guest.username} has left.`
      });
      const users = lastEmit(lobby, "updateUsers");
      expect(users.host).toBe(host.username);
      expect(Object.keys(users.players)).toEqual(Object.keys(stored.players));
      expect(lastEmit(lobby, "updateChat").chatMessages.at(-1).message).toBe(
        `${guest.username} has left.`
      );
    }

    expect(Object.keys((await lobby.document()).players).sort()).toEqual(
      staying.sort()
    );
  });

  it("hands a leaving host's lobby to a player who stays, every time", async () => {
    // The database picks the new host at random. With two players, correct code always picks the
    // one who stays, but a regression that lets the leaver be picked again shows in only half of
    // the lobbies, so 12 lobbies make a miss about 1 in 4000.
    for (let trial = 0; trial < 12; trial++) {
      resetLimits(); // twelve lobbies log in more players than the login limit allows
      const lobby = await createLobby({ members: 2 });
      const [host, guest] = lobby.players;
      socketFake.reset();

      expect((await lobby.leave(host)).status).toBe(200);

      const stored = await lobby.document();
      expect(stored.host).toBe(guest.username);
      expect(Object.keys(stored.players)).toEqual([guest.username]);
      expect(lastEmit(lobby, "updateUsers").host).toBe(guest.username);
    }
  }, 60_000);

  it("answers 404 to a player who is not in the lobby", async () => {
    const lobby = await createLobby({ members: 2 });
    const { cookie } = await createUser();

    const res = await request
      .post(`/api/lobby/leave/${lobby.lobbyId}`)
      .set("Cookie", cookie)
      .send({});

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      message: "Lobby not found or player not in lobby."
    });
    expect(Object.keys((await lobby.document()).players)).toHaveLength(2);
  });
});

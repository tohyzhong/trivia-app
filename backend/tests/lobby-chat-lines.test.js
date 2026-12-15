import { describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

const messages = async (lobby) =>
  (await lobby.document()).chatMessages.map(({ message }) => message);

describe("the chat history of a lobby", () => {
  it("says who created it, who was let in and who saved the settings", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players.map(({ username }) => username);

    expect(await messages(lobby)).toEqual(
      expect.arrayContaining([
        `${host} has created the lobby.`,
        `${host} has approved the join request of ${guest}.`,
        `${host} has updated the game settings.`
      ])
    );
  });

  it("says a turned-down join request was rejected, not kicked", async () => {
    const lobby = await createLobby({ members: 1 });
    const { username } = await createUser();
    const cookie = await loginAs(request, { username });
    await request
      .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
      .set("Cookie", cookie)
      .send({ player: username });

    await request
      .post(`/api/lobby/kick/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie)
      .send({ usernameToKick: username, isRejection: true });

    expect((await messages(lobby)).at(-1)).toBe(
      `${lobby.host.username} has rejected ${username} from the lobby.`
    );
  });
});

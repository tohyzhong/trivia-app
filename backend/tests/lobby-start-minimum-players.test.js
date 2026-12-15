import { describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";

describe("starting a multiplayer lobby with one player", () => {
  it.each(["versus-classic", "coop-knowledge"])(
    "is refused in a %s lobby, and the lobby keeps waiting",
    async (type) => {
      const lobby = await createLobby({ type, members: 1 });

      const res = await request
        .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
        .set("Cookie", lobby.host.cookie);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        message: "You can't start a multiplayer game with only 1 player."
      });
      expect((await lobby.document()).gameState.phase).toBe("LOBBY");
    }
  );
});

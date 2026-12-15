import { describe, expect, it } from "vitest";
import User from "../models/User.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const check = (cookie) => request.get("/api/lobby/check").set("Cookie", cookie);

describe("GET /api/lobby/check", () => {
  it("names the lobby a player is in, for the host and for a guest", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await createLobby({ type: "solo-classic", members: 1 });

    for (const player of lobby.players) {
      const res = await check(player.cookie);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        lobbyId: lobby.lobbyId,
        status: "waiting",
        categories: ["General"],
        currency: 0
      });
    }
  });

  it("answers no lobby for a player who is in none", async () => {
    await createLobby({ type: "versus-classic", members: 2 });
    const outsider = await createUser();

    const res = await check(outsider.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ lobbyId: null, status: "" });
  });

  it("answers 400 for a player whose game is banned", async () => {
    const banned = await createUser();
    await User.updateOne({ username: banned.username }, { gameBan: true });

    const res = await check(banned.cookie);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("User banned.");
  });
});

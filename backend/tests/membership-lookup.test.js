import { describe, expect, it } from "vitest";
import { lobbyOf } from "../game/membership.js";
import { createLobby } from "./helpers/lobbyBuilder.js";

describe("the lobby of an account", () => {
  it("answers only the fields asked for, and not the database id", async () => {
    const lobby = await createLobby({ members: 2 });
    const [host, guest] = lobby.players;

    expect(await lobbyOf(guest.username, { host: 1 })).toEqual({
      host: host.username
    });
  });

  it("answers null for an account that is in no lobby", async () => {
    await createLobby({ members: 2 });

    expect(await lobbyOf("nobody", { host: 1 })).toBeNull();
  });
});

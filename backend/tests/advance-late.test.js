import { describe, expect, it } from "vitest";
import { createLobby } from "./helpers/lobbyBuilder.js";

describe("an advance request for the round that is open", () => {
  it("is still refused while the round may not end", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();

    const res = await lobby.advance(lobby.host, { round: 1 });

    expect(res.status).toBe(409);
  });
});

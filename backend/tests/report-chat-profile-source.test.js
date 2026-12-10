import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const LINE = "a line only the reported player wrote";

describe("a report made from a profile page", () => {
  it("puts no lobby chat in any email, even when it names a lobby both players are in", async () => {
    const target = await createUser();
    await Lobby.create({
      lobbyId: "report-lobby",
      host: target.username,
      gameType: "versus-classic",
      players: {
        [fixtures.basic.username]: { ready: true },
        [target.username]: { ready: true }
      },
      chatMessages: [
        { sender: target.username, message: LINE, timestamp: new Date() }
      ]
    });

    const res = await request
      .post("/api/profile/report")
      .set("Cookie", fixtures.basic.cookie)
      .send({
        reported: target.username,
        source: "profile",
        lobbyId: "report-lobby",
        reasons: ["Spam"]
      });

    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(2);
    for (const { html } of mail.sent) expect(html).not.toContain(LINE);
  });
});

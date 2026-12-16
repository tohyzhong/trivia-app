import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const ADMIN = "therizzquiz@gmail.com";
const LINE = "a line only the reported player wrote";

// A lobby where the reported player wrote one line; `members` are the players the lobby holds.
async function lobbyWith(reported, members) {
  await Lobby.create({
    lobbyId: "report-lobby",
    host: reported,
    gameType: "versus-classic",
    // A player state with a field: an empty one is dropped when the lobby is stored.
    players: Object.fromEntries(members.map((name) => [name, { ready: true }])),
    chatMessages: [{ sender: reported, message: LINE, timestamp: new Date() }]
  });
}

const report = (reported) =>
  request
    .post("/api/profile/report")
    .set("Cookie", fixtures.basic.cookie)
    .send({
      reported,
      source: "lobby",
      lobbyId: "report-lobby",
      reasons: ["Spam"]
    });

const htmlTo = (address) => mail.to(address).map(({ html }) => html);

describe("the chat of a report", () => {
  it("goes into the admins' email only, when the reporter is a player of the lobby", async () => {
    const target = await createUser();
    await lobbyWith(target.username, [
      fixtures.basic.username,
      target.username
    ]);

    const res = await report(target.username);

    expect(res.status).toBe(200);
    expect(htmlTo(ADMIN)).toHaveLength(1);
    expect(htmlTo(ADMIN)[0]).toContain(LINE);
    expect(htmlTo(fixtures.basic.email)).toHaveLength(1);
    expect(htmlTo(fixtures.basic.email)[0]).not.toContain(LINE);
  });

  it("is in no email when the reporter is not a player of the lobby, and the report still goes through", async () => {
    const target = await createUser();
    await lobbyWith(target.username, [target.username]);

    const res = await report(target.username);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Report submitted successfully.");
    expect(htmlTo(ADMIN)).toHaveLength(1);
    expect(mail.sent).toHaveLength(2);
    for (const { html } of mail.sent) expect(html).not.toContain(LINE);
  });

  it("holds only the lines of the reported player, in a report mail with the reporter's and the reasons", async () => {
    await createUser({ username: "basic_user" });
    await Lobby.create({
      lobbyId: "report-lobby",
      host: "basic_user",
      gameType: "versus-classic",
      players: { [fixtures.basic.username]: { ready: true } },
      chatMessages: [
        {
          sender: "basic_user",
          message: "You are so bad at this game!",
          timestamp: new Date("2023-01-01T12:00:00Z")
        },
        {
          sender: "basic_user",
          message: "lol gg ez",
          timestamp: new Date("2023-01-01T12:01:00Z")
        },
        {
          sender: "admin_user",
          message: "Not basic user message",
          timestamp: new Date("2023-01-01T12:02:00Z")
        }
      ]
    });

    const res = await report("basic_user");

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/report submitted successfully/i);
    const [admins] = mail.to(ADMIN);
    expect(admins.subject).toBe("User Report: basic_user");
    expect(admins.html).toContain("<strong>Reported User:</strong> basic_user");
    expect(admins.html).toContain("<strong>Reporter:</strong> basic</p>");
    expect(admins.html).toContain("Spam");
    expect(admins.html).toContain("You are so bad at this game!");
    expect(admins.html).toContain("lol gg ez");
    expect(admins.html).not.toContain("Not basic user message");
  });
});

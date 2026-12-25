import { describe, expect, it } from "vitest";
import { socketFake } from "./helpers/fakes.js";
import { playToTheLastAdvance } from "./helpers/finishedMatch.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";

const sent = (name) =>
  socketFake.emitted
    .filter(({ event }) => event === name)
    .map((e) => e.payload);

describe("the XP of a finished match", () => {
  it("is in the stored results and in what the room is told", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    await playToTheLastAdvance(lobby, lobby.players, {});

    for (const player of lobby.players) await lobby.advance(player);

    // 3 of 3 correct on the day's first match: 20 x 3 / 10 + 5 x 3 + 50 = 71 XP.
    const xp = {
      gained: 71,
      level: 1,
      xp: 71,
      xpToNext: 100,
      prestige: 0,
      levelUps: [],
      levelCoins: 0
    };
    const { lastMatch } = (await lobby.document()).gameState;
    const told = sent("updateState").at(-1).gameState.lastMatch;
    for (const { username } of lobby.players) {
      expect(lastMatch[username].xp).toEqual(xp);
      expect(told[username].xp).toEqual(xp);
    }
    expect(sent("updateCurrency").map((total) => typeof total)).toEqual([
      "number",
      "number"
    ]);
  });
});

describe("a profile", () => {
  async function seenByAnother(profile) {
    await createUser({ username: "racer", profile });
    const { username } = await createUser();
    const cookie = await loginAs(request, { username });
    const res = await request.get("/api/profile/racer").set("Cookie", cookie);
    expect(res.status).toBe(200);
    return res.body;
  }

  it("shows another player the level, XP, prestige and equipped items", async () => {
    const body = await seenByAnother({
      progress: { level: 4, xp: 82.5, prestige: 2, v: 3 },
      cosmetics: { owned: ["level-5"], equipped: { frame: "level-5" } }
    });

    expect(body).toMatchObject({
      level: 4,
      xp: 82.5,
      xpToNext: 175,
      prestige: 2,
      equipped: { frame: "level-5" }
    });
    expect(body).not.toHaveProperty("progress");
    expect(body).not.toHaveProperty("cosmetics");
  });

  it("shows a profile with no XP yet at the start", async () => {
    expect(await seenByAnother()).toMatchObject({
      level: 1,
      xp: 0,
      xpToNext: 100,
      prestige: 0,
      equipped: {}
    });
  });
});

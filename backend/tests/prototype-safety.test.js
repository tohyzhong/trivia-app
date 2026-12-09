import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const classicQuestion = (category = "General", n = 1) => ({
  question: `Question ${n}?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category,
  difficulty: 1,
  approved: true
});

const post = (path, cookie, body) =>
  request.post(path).set("Cookie", cookie).send(body);

beforeEach(async () => {
  await ClassicQuestion.create(classicQuestion());
});

// Plays a solo classic lobby through every round; the last advance settles the match.
async function playToTheEnd(lobby) {
  await lobby.start();
  const [player] = lobby.players;
  for (let round = 0; round < 3; round++) {
    await lobby.submit(player, await lobby.correctOption());
    await lobby.advance(player);
  }
}

async function revealsForAnUnrelatedPlayer() {
  const lobby = await createLobby({ type: "solo-classic", members: 1 });
  await lobby.start();
  const res = await lobby.submit(lobby.players[0], await lobby.correctOption());
  return res.body.message;
}

describe("a lobby type that is a prototype key", () => {
  it("keeps unrelated games revealing after a prototype-key attempt", async () => {
    const attacker = await createUser();
    const attempt = await post("/api/lobby/create", attacker.cookie, {
      gameType: "__proto__-classic"
    });

    expect(attempt.status).toBe(400);
    expect(await revealsForAnUnrelatedPlayer()).toBe(
      "All players submitted. Answer revealed."
    );
    expect(Object.prototype).not.toHaveProperty("total");
  });
});

describe("a category that is a prototype key", () => {
  it("settles a match without touching Object.prototype", async () => {
    await ClassicQuestion.insertMany(
      [1, 2, 3].map((n) => classicQuestion("__proto__", n))
    );
    const lobby = await createLobby({
      type: "solo-classic",
      members: 1,
      settings: { categories: ["__proto__"] }
    });

    await playToTheEnd(lobby);

    expect((await lobby.document()).status).toBe("waiting");
    expect(Object.prototype).not.toHaveProperty("total");
    const profile = await Profile.collection.findOne({
      username: lobby.players[0].username
    });
    expect(profile.leaderboardStats.classic.solo.overall.total).toBe(3);
    expect(await revealsForAnUnrelatedPlayer()).toBe(
      "All players submitted. Answer revealed."
    );
  });
});

describe("membership by own property", () => {
  async function victimLobby() {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    await lobby.start();
    const outsider = await createUser({
      username: "constructor",
      profile: { powerups: { hintBoosts: 0, addTimes: 1, doublePoints: 0 } }
    });
    return { lobby, outsider };
  }

  it("refuses a user named like a prototype key a power-up in another lobby", async () => {
    const { lobby, outsider } = await victimLobby();
    const before = (await lobby.document()).gameState.lastUpdate;

    const res = await post(
      `/api/lobby/use-powerup/${lobby.lobbyId}`,
      outsider.cookie,
      { powerupName: "Add Time" }
    );

    expect(res.status).toBe(400);
    expect((await lobby.document()).gameState.lastUpdate).toEqual(before);
  });

  it("refuses such a user advancing another lobby", async () => {
    const { lobby, outsider } = await victimLobby();
    await lobby.submit(lobby.players[0], await lobby.correctOption());
    // A non-member is answered as if the lobby did not exist.
    expect((await lobby.advance(outsider)).status).toBe(404);
  });

  it("rejects an unknown power-up name", async () => {
    const { lobby } = await victimLobby();
    const res = await post(
      `/api/lobby/use-powerup/${lobby.lobbyId}`,
      lobby.players[0].cookie,
      { powerupName: "constructor" }
    );
    expect(res.status).toBe(400);
  });
});

describe("co-op votes keyed by answer text", () => {
  it.each(["constructor", "__proto__", "toString"])(
    "scores a round in which a member answers %s",
    async (answer) => {
      const lobby = await createLobby({ type: "coop-knowledge", members: 2 });
      await lobby.start();
      const [first, second] = lobby.players;

      const a = await lobby.submit(first, answer);
      const b = await lobby.submit(second, "x");

      expect(a.status).toBe(200);
      expect(b.body.message).toBe("Answer revealed (co-op).");
    }
  );

  it("reveals a timed-out round in which a member answered constructor", async () => {
    const lobby = await createLobby({ type: "coop-knowledge", members: 2 });
    await lobby.start();
    await lobby.submit(lobby.players[0], "constructor");
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.lastUpdate": new Date(Date.now() - 120000) } }
    );

    expect((await lobby.reveal(lobby.players[1])).status).toBe(200);
  });
});

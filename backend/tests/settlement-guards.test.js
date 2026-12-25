import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { createUser, loginAs } from "./helpers/users.js";
import {
  BASE_CURRENCY,
  ROUNDS,
  givePlayersCurrency,
  playToTheLastAdvance,
  profileOf
} from "./helpers/finishedMatch.js";

afterEach(() => vi.restoreAllMocks());

const writesStart = (_filter, update) => update.$set?.status === "in-progress";

const longAgo = (lobby) =>
  Lobby.collection.updateOne(
    { lobbyId: lobby.lobbyId },
    { $set: { "gameState.lastUpdate": new Date(Date.now() - 3600 * 1000) } }
  );

async function finishedSoloMatch() {
  const lobby = await createLobby({ type: "solo-classic", members: 1 });
  const [player] = lobby.players;
  await givePlayersCurrency(lobby);
  await playToTheLastAdvance(lobby, [player], { [player.username]: 300 });
  expect((await lobby.advance(player)).status).toBe(200);
  return { lobby, player };
}

describe("a roster player whose stored progress the rules refuse", () => {
  it("is paid without XP while the others are paid in full and the match ends", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [broken, other] = lobby.players;
    await givePlayersCurrency(lobby);
    await playToTheLastAdvance(lobby, lobby.players, {
      [broken.username]: 250,
      [other.username]: 90
    });
    await Profile.collection.updateOne(
      { username: broken.username },
      { $set: { progress: { prestige: 11 } } }
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await lobby.advance(broken);
    const res = await lobby.advance(other);

    expect(res.status).toBe(200);
    expect((await lobby.document()).status).toBe("waiting");
    const skipped = await profileOf(broken);
    expect(skipped.progress).toEqual({ prestige: 11 });
    expect(skipped.coins).toEqual({ earned: 2, bought: BASE_CURRENCY });
    expect(skipped.matchHistory).toHaveLength(1);
    expect(skipped.settledKeys).toHaveLength(1);
    // Three of three right on the first match of the day: 20 x 0.3 + 15 + 50.
    const paid = await profileOf(other);
    expect(paid.progress).toMatchObject({ xp: 71, questionsToday: 3 });
    expect(paid.matchHistory).toHaveLength(1);
    expect(logged).toHaveBeenCalledWith(
      `No XP for ${broken.username} in match ${skipped.settledKeys[0]}:`,
      expect.any(RangeError)
    );
  });
});

describe("a lobby that is not in a match", () => {
  it("refuses to be advanced and settles nothing", async () => {
    const { lobby, player } = await finishedSoloMatch();
    const settled = await profileOf(player);

    for (let i = 0; i <= ROUNDS; i++) {
      await longAgo(lobby);
      expect((await lobby.advance(player)).status).toBe(409);
    }

    expect(await profileOf(player)).toEqual(settled);
    expect((await lobby.document()).status).toBe("waiting");
  });
});

describe("a finishing request that is late", () => {
  it("leaves a game started since as that start made it", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;
    await givePlayersCurrency(lobby);
    await playToTheLastAdvance(lobby, [player], { [player.username]: 300 });
    let restarted;
    interleave("findOne", {
      matches: () => true,
      after: true,
      during: async () => {
        await lobby.advance(player);
        await lobby.readyAll();
        await lobby.start();
        restarted = await lobby.document();
      }
    });

    const late = await lobby.advance(player);

    expect(late.status).toBe(200);
    const stored = await lobby.document();
    expect(stored.status).toBe("in-progress");
    expect(stored.gameState.startedAt).toEqual(restarted.gameState.startedAt);
    expect(stored.gameState.currentQuestion).toBe(1);
    const profile = await profileOf(player);
    expect(profile.matchHistory).toHaveLength(1);
    expect(profile.coins).toEqual({ earned: 3, bought: BASE_CURRENCY });
  });
});

describe("a lobby started before matches carried a roster and a start time", () => {
  it("pays its players once when finishing requests arrive together", async () => {
    const lobby = await createLobby({ type: "solo-classic", members: 1 });
    const [player] = lobby.players;
    await givePlayersCurrency(lobby);
    await playToTheLastAdvance(lobby, [player], { [player.username]: 300 });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $unset: { "gameState.startedAt": "", "gameState.roster": "" } }
    );

    // Each request names the round, as the web client does, so one that arrives after the match
    // is settled is answered as done whatever the order the server takes them in.
    const results = await concurrently(5, () =>
      lobby.advance(player, { round: ROUNDS })
    );

    expect(results.every((res) => res.status === 200)).toBe(true);
    const profile = await profileOf(player);
    expect(profile.coins).toEqual({ earned: 3, bought: BASE_CURRENCY });
    expect(profile.matchHistory).toHaveLength(1);
  });
});

describe("a start while the players change", () => {
  it("answers 409 and starts nothing when a player leaves", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const [, guest] = lobby.players;
    interleave("findOneAndUpdate", {
      matches: writesStart,
      during: () =>
        request
          .post(`/api/lobby/leave/${lobby.lobbyId}`)
          .set("Cookie", guest.cookie)
          .send({})
    });

    const res = await request
      .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie);

    expect(res.status).toBe(409);
    const stored = await lobby.document();
    expect(stored.status).toBe("waiting");
    expect(stored.gameState.roster).toBeUndefined();
  });

  it("answers 409 and starts nothing when a player joins", async () => {
    const lobby = await createLobby({ type: "versus-classic", members: 2 });
    const { username } = await createUser();
    const cookie = await loginAs(request, { username });
    await request
      .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
      .set("Cookie", cookie)
      .send({ player: username });
    interleave("findOneAndUpdate", {
      matches: writesStart,
      during: () =>
        request
          .post(`/api/lobby/approve/${lobby.lobbyId}`)
          .set("Cookie", lobby.host.cookie)
          .send({ usernameToApprove: username, gameType: "versus-classic" })
    });

    const res = await request
      .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie);

    expect(res.status).toBe(409);
    expect((await lobby.document()).status).toBe("waiting");
    vi.restoreAllMocks();
    await request
      .post(`/api/lobby/ready/${lobby.lobbyId}`)
      .set("Cookie", cookie)
      .send({ player: username });
    expect((await lobby.start()).status).toBe(200);
    const { roster } = (await lobby.document()).gameState;
    expect(roster).toHaveLength(3);
    expect(roster).toContain(username);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { publicGameState } from "../game/publicState.js";
import { rulesetFits, UNFIT_MESSAGE } from "../game/rulesets.js";
import { squadAverage, winningSquad } from "../game/squads.js";
import { socketFake } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { choose, teamsLobby } from "./helpers/squadLobby.js";
import { request } from "./helpers/testApp.js";

const THREE_AGAINST_TWO = { A: ["a", "b", "c"], B: ["d", "e"] };

describe("team scoring", () => {
  it.each([
    [
      "the smaller team wins",
      { a: 600, b: 300, c: 0, d: 400, e: 400 },
      300,
      "B"
    ],
    [
      "a member who left with nothing stays in the count",
      { a: 600, b: 300, d: 400, e: 400 },
      300,
      "B"
    ],
    ["the higher average wins", { a: 900, b: 900, d: 1, e: 1 }, 600, "A"],
    [
      "equal averages are a draw",
      { a: 600, b: 600, d: 400, e: 400 },
      400,
      null
    ],
    ["nothing against nothing is a draw", {}, 0, null]
  ])("%s", (_case, scores, averageOfA, winner) => {
    const averages = squadAverage(THREE_AGAINST_TWO, scores);

    expect(averages.A).toBe(averageOfA);
    expect(winningSquad(averages)).toBe(winner);
  });

  it("is a draw when a side has no members", () => {
    const averages = squadAverage({ A: [], B: ["x"] }, { x: 5 });

    expect(winningSquad(averages)).toBeNull();
  });
});

describe("the teams setting", () => {
  it.each([
    ["versus-classic", undefined, true],
    ["versus-knowledge", "quickdraw", true],
    ["coop-classic", "points", false],
    ["solo-classic", "points", false],
    ["versus-classic", "lives", false]
  ])("on a %s lobby with rule %s fits: %s", (gameType, ruleset, fits) => {
    expect(rulesetFits(gameType, { ruleset, teams: true })).toBe(fits);
  });

  const save = async (type, teams) => {
    const lobby = await createLobby({ type });
    const { gameSettings } = await lobby.document();
    const res = await request
      .post(`/api/lobby/updateSettings/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie)
      .send({ gameSettings: { ...gameSettings, teams } });
    return { res, stored: (await lobby.document()).gameSettings.teams };
  };

  it("is saved for a versus lobby", async () => {
    const { res, stored } = await save("versus-classic", true);

    expect(res.status).toBe(200);
    expect(stored).toBe(true);
  });

  it("is refused for a co-op lobby", async () => {
    const { res, stored } = await save("coop-classic", true);

    expect(res.body.message).toBe(UNFIT_MESSAGE);
    expect(res.status).toBe(400);
    expect(stored).toBeUndefined();
  });
});

const teamOf = async (lobby, player) =>
  (await lobby.document()).players[player.username].team;

describe("choosing a team", () => {
  it.each([
    ["versus-classic", "lobby"],
    ["versus-knowledge", "knowledgelobby"]
  ])("is stored for the player of a %s lobby", async (type, base) => {
    const lobby = await createLobby({ type, settings: { teams: true } });
    const [, guest] = lobby.players;

    expect((await choose(lobby, guest, "B", base)).status).toBe(200);
    expect(await teamOf(lobby, guest)).toBe("B");
    const chosen = { [guest.username]: { team: "B" } };
    expect(socketFake.emitted.at(-1)).toMatchObject({
      event: "updateUsers",
      payload: { players: chosen }
    });
    const { body } = await request
      .post(`/api/lobby/connect/${lobby.lobbyId}`)
      .set("Cookie", lobby.host.cookie);
    expect(body.lobbyDetails.players).toMatchObject(chosen);
  });

  it("refuses a team that does not exist", async () => {
    const lobby = await createLobby({ settings: { teams: true } });

    expect((await choose(lobby, lobby.host, "C")).status).toBe(400);
    expect(await teamOf(lobby, lobby.host)).toBeUndefined();
  });

  it("refuses a change once the match has started", async () => {
    const lobby = await createLobby();
    await lobby.start();

    expect((await choose(lobby, lobby.host, "A")).status).toBe(409);
    expect(await teamOf(lobby, lobby.host)).toBeUndefined();
  });

  it("refuses somebody who is not in the lobby", async () => {
    const lobby = await createLobby({ settings: { teams: true } });
    const other = await createLobby({ settings: { teams: true } });

    expect((await choose(lobby, other.host, "A")).status).toBe(404);
  });
});

const startOf = (lobby) =>
  request
    .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie);

describe("starting a teams match", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["one team has a single player", ["A", "A", "B"]],
    ["a player has not chosen a team", ["A", "A", "B", "B", null]],
    ["nobody is on team B", ["A", "A"]]
  ])("is refused when %s", async (_case, sides) => {
    const lobby = await teamsLobby(sides);

    const res = await startOf(lobby);

    expect(res.status).toBe(403);
    expect(res.body.message).toBe(
      "Every player must choose a team, and each team needs at least 2 players."
    );
    expect((await lobby.document()).gameState.phase).toBe("LOBBY");
  });

  it("is refused when a player changes team while it starts", async () => {
    const lobby = await teamsLobby(["A", "B", "A", "B"]);
    // The switch lands after the start has read the teams and before it writes them.
    interleave("findOneAndUpdate", {
      matches: (filter) => "$expr" in filter,
      during: () => choose(lobby, lobby.players[2], "B")
    });

    const res = await startOf(lobby);

    expect(res.body.message).toBe(
      "The lobby changed while it was starting. Try again."
    );
    expect(res.status).toBe(409);
    expect((await lobby.document()).gameState.phase).toBe("LOBBY");
  });

  it("freezes the two teams and sends them with the public state", async () => {
    const lobby = await teamsLobby(["A", "B", "A", "B"]);
    const [a, b, c, d] = lobby.players.map((p) => p.username);
    const squads = { A: [a, c], B: [b, d] };

    expect((await startOf(lobby)).status).toBe(200);

    const document = await lobby.document();
    expect(document.gameState.squads).toEqual(squads);
    expect(publicGameState(document).squads).toEqual(squads);
  });

  it("keeps the teams of a lobby with teams off out of the match", async () => {
    const lobby = await createLobby();
    await choose(lobby, lobby.host, "A");

    expect((await startOf(lobby)).status).toBe(200);
    expect((await lobby.document()).gameState.squads).toBeUndefined();
  });
});

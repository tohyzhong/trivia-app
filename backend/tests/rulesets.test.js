import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import {
  countedRounds,
  paysLeaderboardScore,
  refusesPowerup,
  rulesetFits,
  rulesetOf,
  sourceOf
} from "../game/rulesets.js";
import { interleave } from "./helpers/interleave.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { give, stockOf, use } from "./helpers/powerups.js";
import { request } from "./helpers/testApp.js";

describe("the ruleset of a lobby", () => {
  it("is points where none is stored", () => {
    expect(rulesetOf({ gameSettings: {} })).toBe("points");
    expect(rulesetOf({ gameSettings: { ruleset: "quickdraw" } })).toBe(
      "quickdraw"
    );
  });

  it.each([
    ["points", "solo-classic", true],
    ["points", "coop-knowledge", true],
    ["quickdraw", "solo-classic", true],
    ["quickdraw", "versus-knowledge", true],
    ["quickdraw", "coop-classic", false],
    ["lives", "versus-classic", true],
    ["lives", "versus-knowledge", true],
    ["lives", "solo-classic", false],
    ["lives", "coop-knowledge", false],
    ["rarehunt", "solo-knowledge", true],
    ["rarehunt", "versus-knowledge", true],
    ["rarehunt", "coop-knowledge", false],
    ["rarehunt", "versus-classic", false],
    ["crowdmatch", "solo-knowledge", true],
    ["crowdmatch", "solo-classic", false]
  ])("%s in a %s lobby fits: %s", (ruleset, gameType, fits) => {
    expect(rulesetFits(gameType, { ruleset })).toBe(fits);
  });

  it("does not fit lives with teams", () => {
    const settings = { ruleset: "lives", teams: true };

    expect(rulesetFits("versus-classic", settings)).toBe(false);
  });

  it("fits a lobby that stores none", () => {
    expect(rulesetFits("coop-classic", {})).toBe(true);
  });

  it("draws prompts for the crowd rules and the question bank otherwise", () => {
    expect(
      ["points", "quickdraw", "rarehunt", "crowdmatch"].map(sourceOf)
    ).toEqual(["bank", "bank", "prompts", "prompts"]);
  });

  it.each(["rarehunt", "crowdmatch"])(
    "refuses Double Points and Hint Boost in %s, not Add Time",
    (ruleset) => {
      const lobby = { gameSettings: { ruleset } };

      expect(
        ["Double Points", "Hint Boost", "Add Time"].map((name) =>
          refusesPowerup(lobby, name)
        )
      ).toEqual([true, true, false]);
    }
  );

  it("counts every question toward XP", () => {
    expect(countedRounds({ gameSettings: { numQuestions: 7 } })).toBe(7);
  });

  it("pays a leaderboard score for points and lives only", () => {
    expect(
      ["points", "lives", "quickdraw", "rarehunt", "crowdmatch"].map(
        paysLeaderboardScore
      )
    ).toEqual([true, true, false, false, false]);
  });
});
const UNFIT = "This mode does not fit that lobby type.";

const settings = {
  name: "Test lobby",
  numQuestions: 3,
  timePerQuestion: 20,
  difficulty: 2,
  categories: ["General"],
  publicVisible: false
};

const save = (lobby, extra = {}) =>
  request
    .post(`/api/lobby/updateSettings/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie)
    .send({ gameSettings: { ...settings, ...extra } });

// A state no route writes: what an older build could have stored.
const store = (lobby, fields) =>
  Lobby.collection.updateOne({ lobbyId: lobby.lobbyId }, { $set: fields });

const storedSettings = async (lobby) => (await lobby.document()).gameSettings;

const start = (lobby) =>
  request
    .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
    .set("Cookie", lobby.host.cookie);

describe("saving a ruleset", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stores quickdraw for a versus lobby", async () => {
    const lobby = await createLobby();

    const res = await save(lobby, { ruleset: "quickdraw" });

    expect(res.status).toBe(200);
    expect((await storedSettings(lobby)).ruleset).toBe("quickdraw");
  });

  it.each([{ ruleset: "rarehunt" }, { ruleset: "teams" }, { teams: "yes" }])(
    "refuses %o",
    async (extra) => {
      const lobby = await createLobby();
      const before = await storedSettings(lobby);

      const res = await save(lobby, extra);

      expect(res.status).toBe(400);
      expect(await storedSettings(lobby)).toEqual(before);
    }
  );

  it.each([1, 5])("stores lives with %i lives", async (lives) => {
    const lobby = await createLobby();

    const res = await save(lobby, { ruleset: "lives", lives });

    expect(res.status).toBe(200);
    expect(await storedSettings(lobby)).toMatchObject({
      ruleset: "lives",
      lives
    });
  });

  it.each([0, 6, 2.5, "3"])("refuses %o lives", async (lives) => {
    const lobby = await createLobby();
    const before = await storedSettings(lobby);

    const res = await save(lobby, { ruleset: "lives", lives });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Lives must be between 1 and 5 (inclusive).");
    expect(await storedSettings(lobby)).toEqual(before);
  });

  it.each(["solo-classic", "coop-classic"])(
    "refuses lives on a %s lobby",
    async (type) => {
      const lobby = await createLobby({
        type,
        members: type.startsWith("solo") ? 1 : 2
      });

      const res = await save(lobby, { ruleset: "lives" });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ message: UNFIT });
    }
  );

  it("refuses lives for a lobby that already plays in teams", async () => {
    const lobby = await createLobby();
    await store(lobby, { "gameSettings.teams": true });

    const res = await save(lobby, { ruleset: "lives" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: UNFIT });
  });

  it("never starts a lobby stored with both lives and teams", async () => {
    const lobby = await createLobby();
    await store(lobby, {
      "gameSettings.ruleset": "lives",
      "gameSettings.teams": true
    });

    const res = await start(lobby);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: UNFIT });
  });

  it("refuses quickdraw on a co-op lobby", async () => {
    const lobby = await createLobby({ type: "coop-classic" });
    const before = await storedSettings(lobby);

    const res = await save(lobby, { ruleset: "quickdraw" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: UNFIT });
    expect(await storedSettings(lobby)).toEqual(before);
  });

  it("judges a save that omits the ruleset by the stored one", async () => {
    const lobby = await createLobby({ type: "coop-classic" });
    await store(lobby, { "gameSettings.ruleset": "quickdraw" });

    const res = await save(lobby);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: UNFIT });
  });

  it("asks to try again when the stored ruleset changed between the check and the write", async () => {
    const lobby = await createLobby();
    interleave("findOne", {
      after: true,
      matches: (filter) => filter.host !== undefined,
      during: () => store(lobby, { "gameSettings.ruleset": "quickdraw" })
    });

    const res = await save(lobby);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      message: "The settings changed, try again."
    });
  });

  it("never starts a lobby stored with a ruleset that does not fit", async () => {
    const lobby = await createLobby({ type: "coop-classic" });
    await store(lobby, { "gameSettings.ruleset": "quickdraw" });

    const res = await start(lobby);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: UNFIT });
  });
});

describe("power-ups in a Quick Draw match", () => {
  const started = async () => {
    const lobby = await createLobby({ settings: { ruleset: "quickdraw" } });
    await lobby.start();
    await give(lobby.host, { doublePoints: 1, addTimes: 1, hintBoosts: 1 });
    return lobby;
  };

  it("refuses Double Points without taking it", async () => {
    const lobby = await started();

    const res = await use(lobby, lobby.host, "Double Points");

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      message: "Double Points cannot be used in this scoring mode."
    });
    expect((await stockOf(lobby.host)).doublePoints).toBe(1);
    const { playerStates } = (await lobby.document()).gameState;
    expect(playerStates[lobby.host.username].powerups["Double Points"]).toBe(
      false
    );
  });

  it.each(["Add Time", "Hint Boost"])("allows %s", async (name) => {
    const lobby = await started();

    const res = await use(lobby, lobby.host, name);

    expect(res.status).toBe(200);
  });
});

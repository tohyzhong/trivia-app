import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { clearReports, removeIdleLobbies } from "../utils/tasks.js";
import { socketFake } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";
import { createUser } from "./helpers/users.js";

const HOUR_AGO = () => new Date(Date.now() - 60 * 60 * 1000);

const lobby = (lobbyId, lastActivity) =>
  Lobby.create({
    lobbyId,
    host: lobbyId,
    gameType: "solo-classic",
    lastActivity
  });

const stored = async () =>
  (await Lobby.find().lean()).map((l) => l.lobbyId).sort();
const announced = () =>
  socketFake.emitted
    .filter(({ event }) => event === "lobbyDeleted")
    .map(({ payload }) => payload)
    .sort();

afterEach(() => vi.restoreAllMocks());

describe("the idle lobby sweep", () => {
  it("deletes only idle lobbies and announces each", async () => {
    await lobby("idle-one", HOUR_AGO());
    await lobby("idle-two", HOUR_AGO());
    await lobby("busy", new Date());

    expect(await removeIdleLobbies()).toBe(2);

    expect(await stored()).toEqual(["busy"]);
    expect(announced()).toEqual(["idle-one", "idle-two"]);
  });

  it("does not announce a lobby that became active while it ran", async () => {
    await lobby("idle", HOUR_AGO());
    await lobby("revived", HOUR_AGO());
    let revived = false;
    const revive = async () => {
      if (revived) return;
      revived = true;
      await Lobby.updateOne(
        { lobbyId: "revived" },
        { lastActivity: new Date() }
      );
    };
    // Right before the first write that deletes a lobby, however the sweep deletes them.
    for (const method of ["deleteMany", "findOneAndDelete"])
      interleave(method, { matches: () => true, during: revive });

    await removeIdleLobbies();

    expect(await stored()).toEqual(["revived"]);
    expect(announced()).toEqual(["idle"]);
  });
});

describe("the nightly report reset", () => {
  it("empties open reports and leaves the other profiles unwritten", async () => {
    const reported = await createUser({
      profile: { reports: { someone: ["Spam"] } }
    });
    const quiet = await createUser();
    const writtenAt = async () =>
      (await Profile.findById(quiet.profile._id).lean()).updatedAt;
    const before = await writtenAt();

    await clearReports();

    const after = await Profile.findById(reported.profile._id).lean();
    expect(after.reports ?? {}).toEqual({});
    expect(await writtenAt()).toEqual(before);
  });
});

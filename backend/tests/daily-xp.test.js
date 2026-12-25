import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DailyAttempt from "../models/DailyAttempt.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import {
  TODAY,
  account,
  guess,
  guest,
  makeToday,
  on,
  poolQuestion,
  restoreDay,
  signedInAgain
} from "./helpers/daily.js";
import { socketFake, unreachable } from "./helpers/fakes.js";
import { interleave } from "./helpers/interleave.js";

const ANSWER = "Gigachad";
const WRONG = ["NPC", "Doge", "Wojak", "Pepe", "Stonks", "Harold"];

beforeEach(async () => {
  on(TODAY);
  await poolQuestion();
  await makeToday();
});
afterEach(restoreDay);

const stored = (player) =>
  Profile.collection.findOne({ username: player.username });

async function miss(player) {
  let res;
  for (const text of WRONG) res = await guess(player, text);
  return res;
}

describe("the XP of a daily puzzle", () => {
  // One question of a ten-question match: 20 / 10 to finish, 5 if right, and 50 on the first
  // result of the day.
  it("pays 57 for a solve that is the first result of the day", async () => {
    const player = await account();

    const res = await guess(player, ANSWER);

    expect(res.status).toBe(200);
    const profile = await stored(player);
    expect(profile.progress).toMatchObject({
      level: 1,
      xp: 57,
      day: TODAY,
      questionsToday: 1
    });
    expect(profile.settledKeys).toEqual([`daily:${TODAY}`]);
  });
});

describe("a daily grant and the shown balance", () => {
  const sent = () =>
    socketFake.emitted.filter(({ event }) => event === "updateCurrency");

  it("sends the new total when the XP paid a level's coins", async () => {
    const player = await account({
      profile: { progress: { level: 1, xp: 50 } }
    });

    await guess(player, ANSWER);

    // 50 + 57 XP pass the 100 of level 1, which pays 25 coins.
    expect(sent()).toEqual([
      { room: `user:${player.username}`, event: "updateCurrency", payload: 25 }
    ]);
  });

  it("sends nothing when the balance did not change", async () => {
    await guess(await account(), ANSWER);

    expect(sent()).toEqual([]);
  });
});

describe("a daily puzzle finished just before UTC midnight", () => {
  // The grant runs after the guess is stored, by when the day may have turned.
  it("counts for the day it was finished on", async () => {
    on(TODAY, "23:59:59");
    const player = await account();
    interleave("findOneAndUpdate", {
      collection: DailyAttempt.collection,
      matches: (filter) => filter.status === "playing",
      after: true,
      during: () => vi.setSystemTime(new Date("2027-04-22T00:00:01Z"))
    });

    await guess(player, ANSWER);

    expect((await stored(player)).progress).toMatchObject({
      xp: 57,
      day: TODAY
    });
  });
});

describe("a balance update that cannot be sent", () => {
  // 50 + 57 XP pay a level's coins, so there is a new balance to send.
  it("still answers the guess and does not log the paid XP as lost", async () => {
    const player = await account({
      profile: { progress: { level: 1, xp: 50 } }
    });
    socketFake.live = unreachable;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await guess(player, ANSWER);

    expect(res.status).toBe(200);
    expect((await stored(player)).progress).toMatchObject({ level: 2 });
    expect(logged.mock.calls.flat().join(" ")).not.toContain("No XP");
  });
});

describe("a daily grant that fails", () => {
  it("still answers the guess and logs what to repair by hand", async () => {
    const player = await account();
    vi.spyOn(Profile.collection, "findOneAndUpdate").mockRejectedValue(
      new Error("database away")
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await guess(player, ANSWER);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("won");
    expect((await stored(player)).progress).toBeUndefined();
    expect(logged).toHaveBeenCalledWith(
      `No XP for ${player.username}, key daily:${TODAY}, {"answered":1,"total":1,"correct":1}:`,
      expect.objectContaining({ message: "database away" })
    );
  });
});

describe("what a daily puzzle pays, once", () => {
  // The second result of the day is paid at full rate: 20 / 10 to finish and nothing for a miss.
  it("pays 2 for a miss that follows a match of the day", async () => {
    const player = await account({
      profile: {
        progress: { level: 1, xp: 0, day: TODAY, questionsToday: 10, v: 1 }
      }
    });

    await miss(player);

    expect((await stored(player)).progress).toMatchObject({
      xp: 2,
      questionsToday: 11
    });
  });

  // Nothing right: 20 / 10 to finish, and 50 on the first result of the day.
  it("pays 52 for a miss that is the first result of the day", async () => {
    const player = await account();

    await miss(player);

    expect((await stored(player)).progress).toMatchObject({
      xp: 52,
      questionsToday: 1
    });
  });

  it("pays once when the finishing request is sent twice at once", async () => {
    const player = await account();

    await concurrently(2, () => guess(player, ANSWER));

    expect((await stored(player)).progress).toMatchObject({
      xp: 57,
      questionsToday: 1,
      v: 1
    });
  });

  // The settled keys are emptied, as 50 later results would: only the finished puzzle then stands
  // between a second request and a second payment.
  it.each([
    ["the same day", TODAY],
    ["a later day", "2027-04-22"]
  ])(
    "pays nothing for a guess sent again on %s after its key is gone",
    async (_, date) => {
      const player = await account();
      await guess(player, ANSWER);
      await Profile.collection.updateOne(
        { username: player.username },
        { $set: { settledKeys: [] } }
      );
      on(date);

      const res = await guess(signedInAgain(player), ANSWER);

      expect(res.status).toBe(409);
      expect((await stored(player)).progress).toMatchObject({ xp: 57, v: 1 });
    }
  );

  it("pays nothing for a past puzzle", async () => {
    const player = await account();
    on("2027-04-22");

    const res = await guess(signedInAgain(player), ANSWER);

    expect(res.body.status).toBe("won");
    expect((await stored(player)).progress).toBeUndefined();
  });

  // A grant for a guest, who has no profile, would end at its read.
  it("looks up no profile for a guest", async () => {
    const reads = vi.spyOn(Profile.collection, "findOne");

    const res = await guess(await guest(), ANSWER);

    expect(res.body.status).toBe("won");
    expect(reads).not.toHaveBeenCalled();
  });
});

describe("the badge in a lobby after a puzzle", () => {
  const seated = async (player) => {
    await Lobby.collection.insertOne({
      lobbyId: "WITH",
      host: player.username,
      gameState: { phase: "LOBBY" },
      players: { [player.username]: { ready: false, level: 1 } }
    });
    socketFake.reset();
  };
  const level = async (player) =>
    (await Lobby.collection.findOne({ lobbyId: "WITH" })).players[
      player.username
    ].level;
  const rooms = () =>
    socketFake.emitted
      .filter(({ event }) => event === "updateUsers")
      .map(({ room }) => room);

  it("shows the level the puzzle reached, and the room is told", async () => {
    const player = await account({
      profile: { progress: { level: 1, xp: 50 } }
    });
    await seated(player);

    await guess(player, ANSWER);

    expect(await level(player)).toBe(2);
    expect(rooms()).toEqual(["WITH"]);
  });

  it("is left alone by a puzzle that reaches no level", async () => {
    const player = await account();
    await seated(player);

    await guess(player, ANSWER);

    expect(await level(player)).toBe(1);
    expect(rooms()).toEqual([]);
  });
});

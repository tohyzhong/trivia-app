import { vi } from "vitest";
import Profile from "../../models/Profile.js";
import { after } from "./clockFixtures.js";
import { request } from "./testApp.js";

export const NONE = { hintBoosts: 0, addTimes: 0, doublePoints: 0 };

/** Sets a player's stock of each power-up; the ones not named are 0. */
export const give = (player, powerups) =>
  Profile.updateOne(
    { username: player.username },
    { $set: { powerups: { ...NONE, ...powerups } } }
  );

export const stockOf = async (player) =>
  (await Profile.findOne({ username: player.username }).lean()).powerups;

/** The real use-powerup route, as `player`. */
export const use = (lobby, player, powerupName) =>
  request
    .post(`/api/lobby/use-powerup/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send({ powerupName });

/** Runs `during` right after the first power-up debit or refund call returns. */
export function afterFirstProfileWrite(during) {
  const real = Profile.findOneAndUpdate.bind(Profile);
  let pending = true;
  vi.spyOn(Profile, "findOneAndUpdate").mockImplementation(async (...args) => {
    const result = await real(...args);
    if (pending) {
      pending = false;
      await during();
    }
    return result;
  });
}

/** Moves the faked clock to `seconds` after the round opened. */
export const setTime = (openedAt, seconds) =>
  vi.setSystemTime(after(openedAt, seconds * 1000));

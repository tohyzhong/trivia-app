// Accounts and requests shared by the cosmetics shop's test files.
import Profile from "../../models/Profile.js";
import { request } from "./testApp.js";
import { createUser } from "./users.js";

export const userWith = (username, profile, account) =>
  createUser({ username, profile, ...account });

export const post = (player, path, body) =>
  request.post(`/api/shop/${path}`).set("Cookie", player.cookie).send(body);
export const buy = (player, id) => post(player, "buy-cosmetic", { id });

export const stored = async (player) => {
  const { coins, cosmetics, progress } = await Profile.findOne({
    username: player.username
  }).lean();
  return {
    coins: { earned: coins.earned, bought: coins.bought },
    owned: [...(cosmetics?.owned ?? [])].sort(),
    progress
  };
};

export const holding = (earned, bought, owned = []) =>
  userWith(`holder-${earned}-${bought}`, {
    coins: { earned, bought },
    cosmetics: { owned }
  });

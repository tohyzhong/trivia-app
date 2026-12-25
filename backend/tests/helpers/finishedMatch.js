import Lobby from "../../models/Lobby.js";
import Profile from "../../models/Profile.js";

export const BASE_CURRENCY = 1000;
export const ROUNDS = 3;

export const profileOf = (player) =>
  Profile.collection.findOne({ username: player.username });

export async function givePlayersCurrency(lobby) {
  await Profile.collection.updateMany(
    { username: { $in: lobby.players.map((p) => p.username) } },
    { $set: { coins: { earned: 0, bought: BASE_CURRENCY } } }
  );
}

// Plays every round but the last advance: everyone answers correctly and advances, so the last
// round is revealed and the match waits for its final advance. Then the stored scores are
// overwritten so the payout is known by hand: `scores` maps a username to its final score.
export async function playToTheLastAdvance(lobby, players, scores, afterStart) {
  await lobby.start();
  await afterStart?.();
  for (let round = 1; round <= ROUNDS; round++) {
    for (const player of players) {
      await lobby.submit(player, await lobby.correctOption());
    }
    await lobby.lockAll();
    if (round < ROUNDS) {
      for (const player of players) await lobby.advance(player);
    }
  }
  const set = {};
  for (const [username, score] of Object.entries(scores)) {
    set[`gameState.playerStates.${username}.score`] = score;
  }
  if (Object.keys(set).length === 0) return;
  await Lobby.collection.updateOne({ lobbyId: lobby.lobbyId }, { $set: set });
}

// What other players see of an account beside its name, in lobbies and on the leaderboard.
import Lobby from "../models/Lobby.js";
import { standingOf } from "./progression.js";
import { emitJoinRequests, emitUsers } from "./roomEmits.js";
import { PHASE, perPlayer } from "./transition.js";

/** The profile fields a badge is worked out from. */
export const BADGE_FIELDS = {
  "progress.level": 1,
  "progress.prestige": 1,
  "cosmetics.equipped": 1
};

/** A missing profile, or one with no progress, reads as a new account's. */
export function badgeOf(profile) {
  const { level, prestige, equipped } = standingOf(profile ?? {});
  return { level, prestige, equipped };
}

/**
 * The pipeline stage that gives each member of a lobby the badge the settlement returned for them.
 * It rebuilds `players` from its members alone, so a player who left during the match, and is paid
 * all the same, is never written back into the lobby.
 * @param {{ username: string, badge: object }[]} credited
 */
export function rebadged(credited) {
  const badges = credited.map(({ username, badge }) => ({
    k: username,
    v: badge
  }));
  const own = {
    $filter: {
      input: { $literal: badges },
      as: "badge",
      cond: { $eq: ["$$badge.k", "$$member.k"] }
    }
  };
  const fresh = {
    $first: { $map: { input: own, as: "badge", in: "$$badge.v" } }
  };
  return {
    $set: {
      players: perPlayer({
        $mergeObjects: ["$$member.v", { $ifNull: [fresh, {}] }]
      })
    }
  };
}

/**
 * Writes `badge` over `username`'s entry in `list` of every lobby that holds one and matches
 * `also`, and returns those lobbies. The filter keeps an entry that is gone from being written back.
 * @param {"players" | "joinRequests"} list
 * @param {string} username
 * @param {ReturnType<typeof badgeOf>} badge
 * @param {object} [also]
 */
async function rewrite(list, username, badge, also = {}) {
  const holds = { ...also, [`${list}.${username}`]: { $exists: true } };
  const fields = Object.fromEntries(
    Object.entries(badge).map(([field, value]) => [
      `${list}.${username}.${field}`,
      value
    ])
  );
  await Lobby.updateMany(holds, { $set: fields });
  return Lobby.find(holds, { lobbyId: 1, host: 1, [list]: 1 }).lean();
}

/**
 * Gives `username`'s new badge to every waiting lobby they are a member of and to every request of
 * theirs to join one, and tells those rooms. A running match keeps what its players showed, and
 * takes the new badge at its end. It never throws: the change behind the badge is already stored.
 * @param {string} username
 * @param {ReturnType<typeof badgeOf>} badge
 */
export async function rebadgeLobbies(username, badge) {
  try {
    const waiting = { "gameState.phase": PHASE.LOBBY };
    for (const lobby of await rewrite("players", username, badge, waiting))
      emitUsers(lobby.lobbyId, lobby);
    // A request is no part of a match. It is written under its own key alone: under `players` it
    // would seat the asker without the host's approval.
    for (const lobby of await rewrite("joinRequests", username, badge))
      emitJoinRequests(lobby.lobbyId, lobby.joinRequests);
  } catch (error) {
    console.error(`No badge update in the lobbies of ${username}:`, error);
  }
}

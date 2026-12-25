// @ts-check

/** The two sides of a teams match, as players choose them in the lobby. */
export const SQUADS = /** @type {const} */ (["A", "B"]);

/** @typedef {typeof SQUADS[number]} Squad */
/** @typedef {Record<Squad, string[]>} Squads */
/**
 * One member's side of a finished teams match.
 * @typedef {object} Standing
 * @property {{ team: Squad, teamAverage: number, teamWon: boolean }} shown
 * @property {"win" | "loss" | "draw"} word what the match history calls it
 * @property {string[]} opponents the other team
 */

/**
 * The roster split by the side each player chose.
 * @param {Record<string, { team?: string }>} players
 * @param {string[]} roster
 * @returns {Squads}
 */
export function squadsOf(players, roster) {
  /** @param {Squad} side */
  const on = (side) => roster.filter((name) => players[name]?.team === side);
  return { A: on("A"), B: on("B") };
}

/**
 * Why these players cannot play as two teams, or null: everyone is on a side, so nobody is scored
 * outside a team, and each side has at least two.
 * @param {Record<string, { team?: string }>} players
 */
export function squadRefusal(players) {
  const roster = Object.keys(players);
  const { A, B } = squadsOf(players, roster);
  return A.length < 2 || B.length < 2 || A.length + B.length < roster.length
    ? "Every player must choose a team, and each team needs at least 2 players."
    : null;
}

/**
 * Each team's average over everyone on it at the start: a member who left keeps their score and
 * stays in the count.
 * @param {Squads} squads
 * @param {Record<string, number>} scores by username; a member without one scored nothing
 * @returns {Record<Squad, number>}
 */
export function squadAverage(squads, scores) {
  /** @param {string[]} members */
  const average = (members) =>
    members.reduce((sum, name) => sum + (scores[name] ?? 0), 0) /
    members.length;
  return { A: average(squads.A), B: average(squads.B) };
}

/**
 * The team with the strictly higher average, or null for a draw. A side with no members has no
 * average, and no comparison with it holds, so that is a draw too.
 * @param {Record<Squad, number>} averages
 * @returns {Squad | null}
 */
export function winningSquad({ A, B }) {
  if (A > B) return "A";
  return B > A ? "B" : null;
}

/**
 * @param {Squad} side
 * @param {Squad | null} winner
 */
const wordFor = (side, winner) => {
  if (winner === null) return "draw";
  return side === winner ? "win" : "loss";
};

/**
 * Every member's standing in a finished teams match, by username.
 * @param {Squads} squads
 * @param {Record<string, { score?: number }>} playerStates
 * @returns {Map<string, Standing>}
 */
export function squadStandings(squads, playerStates) {
  const scores = Object.fromEntries(
    SQUADS.flatMap((side) => squads[side]).map((name) => [
      name,
      Object.hasOwn(playerStates, name) ? (playerStates[name].score ?? 0) : 0
    ])
  );
  const averages = squadAverage(squads, scores);
  const winner = winningSquad(averages);
  return new Map(
    SQUADS.flatMap((side) =>
      squads[side].map((name) => [
        name,
        {
          shown: {
            team: side,
            teamAverage: averages[side],
            teamWon: side === winner
          },
          word: wordFor(side, winner),
          opponents: squads[side === "A" ? "B" : "A"]
        }
      ])
    )
  );
}

/**
 * The side a player is on in the running match, if any.
 * @param {Squads | undefined} squads
 * @param {string} name
 */
export const squadOf = (squads, name) =>
  SQUADS.find((side) => squads?.[side].includes(name));

/**
 * The team chat a player may read: their own side's lines, never the other's.
 * @param {{ squads?: Squads, squadChat?: Partial<Record<Squad, object[]>> } | undefined} gameState
 * @param {string} name
 */
export function squadLines(gameState, name) {
  const side = squadOf(gameState?.squads, name);
  return side ? (gameState?.squadChat?.[side] ?? []) : [];
}

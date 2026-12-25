import type {
  Averages,
  MatchResult,
  Squad,
  Squads
} from "../../../types/lobby";

// The names, the smallest size and the scorings repeat the server's rules, which decide:
// backend/game/squads.js and backend/game/rulesets.js.

export const SQUAD_NAMES: Squad[] = ["A", "B"];

/** The scorings a versus match can be split into teams for. */
export const TEAM_RULESETS = new Set(["points", "quickdraw"]);

const MIN_SIZE = 2;

/** An average as it is read: at most two decimals. */
export const shownAverage = (average: number) => Number(average.toFixed(2));

const players = (count: number) => (count === 1 ? "player" : "players");

/** Why a teams lobby cannot start yet, or null when it can. */
export const teamShortfall = (
  usernames: Record<string, Record<string, boolean | string>>
) => {
  const teams = Object.values(usernames).map(({ team }) => team);
  const unchosen = teams.filter((team) => !team).length;
  const parts = unchosen
    ? [
        `${unchosen} ${players(unchosen)} ${unchosen === 1 ? "has" : "have"} not chosen a team`
      ]
    : [];
  for (const name of SQUAD_NAMES) {
    const short = MIN_SIZE - teams.filter((team) => team === name).length;
    if (short > 0) {
      parts.push(`Team ${name} needs ${short} more ${players(short)}`);
    }
  }
  const last = parts.pop();
  if (!last) return null;
  const all = parts.length ? `${parts.join(", ")}, and ${last}` : last;
  return `Can't start yet: ${all}.`;
};

/** The two teams of a finished match, or undefined for a match without teams. */
export const squadsFrom = (
  results: Record<string, MatchResult>
): Squads | undefined => {
  const names = Object.keys(results);
  if (!names.some((name) => results[name].team)) return undefined;
  const on = (team: Squad) =>
    names.filter((name) => results[name].team === team);
  return { A: on("A"), B: on("B") };
};

/** Each team's average as the server settled it. */
export const averagesFrom = (
  results: Record<string, MatchResult>
): Averages => {
  const rows = Object.values(results);
  const of = (team: Squad) =>
    rows.find((row) => row.team === team)?.teamAverage;
  return { A: of("A"), B: of("B") };
};

/** Which team won, with both averages, as the server settled it. */
export const teamVerdict = (results: Record<string, MatchResult>) => {
  const { A: a, B: b } = averagesFrom(results);
  if (a === undefined || b === undefined) return null;
  const winner = Object.values(results).find((row) => row.teamWon)?.team;
  if (!winner) return `Draw: both teams averaged ${shownAverage(a)}.`;
  const [won, lost] = winner === "A" ? [a, b] : [b, a];
  return `Team ${winner} wins, average ${shownAverage(won)} to ${shownAverage(lost)}.`;
};

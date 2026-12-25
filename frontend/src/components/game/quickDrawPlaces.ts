import type { PlayerState } from "../../types/lobby";

const ORDINALS = ["1st", "2nd", "3rd"];

/**
 * The place of each correct answer of a revealed Quick Draw round, by username, in the order of
 * the server's points: equal points share a place. A player alone has none to beat.
 */
export function quickDrawPlaces(
  playerStates: Record<string, PlayerState>
): Record<string, string> {
  const states = Object.values(playerStates);
  if (states.length < 2) return {};
  return Object.fromEntries(
    Object.entries(playerStates)
      // The answer time arrives only with the reveal.
      .filter(([, s]) => s.answerTimeMs !== undefined && s.correctScore! > 0)
      .map(([username, { correctScore }]) => {
        const rank =
          1 +
          states.filter((s) => (s.correctScore ?? 0) > correctScore!).length;
        return [username, ORDINALS[rank - 1] ?? `${rank}th`];
      })
  );
}

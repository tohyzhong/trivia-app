import type { PlayerState, TeamStates } from "../../../types/lobby";

interface RoundResult {
  status: string;
  // Who voted for which option (team games only); a round nobody answered has none.
  votes?: Record<number, string[]>;
}

/** The results the screen shows by round: the team's in a team game, otherwise the player's own. */
export const ownAnswerHistory = (
  teamStates: TeamStates | undefined,
  playerStates: Record<string, PlayerState>,
  user: string
): Record<string, RoundResult> => {
  if (teamStates) {
    return Object.fromEntries(
      Object.entries(teamStates.teamAnswerHistory ?? {}).map(
        ([round, [status, votes]]) => [round, { status, votes }]
      )
    );
  }
  return Object.fromEntries(
    Object.entries(playerStates[user]?.answerHistory ?? {}).map(
      ([round, status]) => [round, { status }]
    )
  );
};

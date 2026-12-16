import React from "react";
import type { PlayerState, TeamStates } from "../../../types/lobby";

interface ScoreLineProps {
  className: string;
  teamStates?: TeamStates;
  playerStates: Record<string, PlayerState>;
  user: string;
}

/** The score with its correct-answer and streak parts: the team's in a team game, otherwise the player's own. */
const ScoreLine: React.FC<ScoreLineProps> = ({
  className,
  teamStates,
  playerStates,
  user
}) => {
  const own = playerStates[user];
  const [score, correct, streak] = teamStates
    ? [
        teamStates["teamScore"],
        teamStates["teamCorrectScore"],
        teamStates["teamStreakBonus"]
      ]
    : [own?.score, own?.correctScore, own?.streakBonus];

  return (
    <p className={className}>
      {`Score: ${score ?? 0} (+${correct ?? 0} (Correct Score) +${streak ?? 0} (Streak Bonus))`}
    </p>
  );
};

export default ScoreLine;

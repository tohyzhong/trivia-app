import React from "react";
import type { PlayerState, TeamStates } from "../../../types/lobby";
import { ownAnswerHistory } from "./ownAnswerHistory";

const RECENT = 5;

interface AnswerHistoryBarProps {
  teamStates?: TeamStates;
  playerStates: Record<string, PlayerState>;
  user: string;
  style?: React.CSSProperties;
}

const COLOR = { correct: "green", wrong: "red", unanswered: "grey" } as const;

/** One dot per recent round: green right, red wrong, grey otherwise; the same results are named in text. */
const AnswerHistoryBar: React.FC<AnswerHistoryBarProps> = ({
  teamStates,
  playerStates,
  user,
  style
}) => {
  const history = ownAnswerHistory(teamStates, playerStates, user);
  const recent = Object.keys(history)
    .sort((a, b) => parseInt(a) - parseInt(b))
    .slice(-RECENT)
    .map((round) => {
      const { status } = history[round];
      const result: keyof typeof COLOR =
        status === "correct" || status === "wrong" ? status : "unanswered";
      return { round, result };
    });

  return (
    <div
      className="answer-history-bar"
      style={style}
      role="img"
      aria-label={`Round results: ${recent.map(({ result }) => result).join(", ") || "none yet"}`}
    >
      {recent.map(({ round, result }) => (
        <div key={round} className={`answer-history-item ${COLOR[result]}`} />
      ))}
    </div>
  );
};

export default AnswerHistoryBar;

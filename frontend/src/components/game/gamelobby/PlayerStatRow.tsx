import React from "react";
import { motion } from "framer-motion";
import PlayerAvatar from "./PlayerAvatar";
import ReportButton from "./ReportButton";
import type { PlayerState } from "../../../types/lobby";

const DOT_COLORS: Record<string, string> = {
  correct: "dot-green",
  wrong: "dot-red"
};

/** The last five answers, oldest first. */
const recentDots = (state: PlayerState) =>
  Object.keys(state?.answerHistory || {})
    .sort((a, b) => parseInt(b) - parseInt(a))
    .slice(0, 5)
    .reverse()
    .map((qNum) => (
      <div
        key={qNum}
        className={`answer-dot ${DOT_COLORS[state.answerHistory[qNum]] ?? "dot-grey"}`}
      />
    ));

interface PlayerStatRowProps {
  username: string;
  state: PlayerState;
  picture: string | undefined;
  isSelf: boolean;
  showScore: boolean;
  onReport: (username: string) => void;
}

const PlayerStatRow: React.FC<PlayerStatRowProps> = ({
  username,
  state,
  picture,
  isSelf,
  showScore,
  onReport
}) => (
  <motion.div
    layout
    className="player-stat-row"
    initial={{ opacity: 0 }}
    animate={{ opacity: state?.absent ? 0.5 : 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.3 }}
  >
    <div className="player-name-with-avatar">
      <PlayerAvatar
        username={username}
        picture={picture}
        ready={state?.ready}
      />

      <span
        className="player-name"
        style={isSelf ? { color: "lightblue" } : {}}
      >
        {username}
        {state?.absent && " (left)"}
        {!isSelf && <ReportButton onClick={() => onReport(username)} />}
      </span>
    </div>
    {showScore && <span className="player-score">{state.score ?? 0}</span>}
    <div className="answer-dot-row">{recentDots(state)}</div>
  </motion.div>
);

export default PlayerStatRow;

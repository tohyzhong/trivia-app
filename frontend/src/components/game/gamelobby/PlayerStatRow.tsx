import React from "react";
import { motion } from "framer-motion";
import PlayerAvatar from "./PlayerAvatar";
import ReportButton from "./ReportButton";
import type { PlayerState } from "../../../types/lobby";
import type { Badge } from "../../cosmetics/badge";
import "../../../styles/quickdraw.css";
import "../../../styles/lives.css";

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

/** "1st" and the answer time, on the fastest player's row. */
const FirstIn = ({ time }: { time: string | undefined }) =>
  time ? (
    <span className="player-first">
      <span className="place-badge">1st</span>
      <span>{time}</span>
    </span>
  ) : null;

/** A heart per life, filled while it is left; a player who is out has none and is tagged. */
const Lives = ({ state, max }: { state: PlayerState; max?: number }) => {
  if (max === undefined) return null;
  const left = state.out ? 0 : (state.lives ?? max);
  return (
    <span className="player-lives">
      {state.out && <span className="place-badge">out</span>}
      <span
        className="hearts"
        role="img"
        aria-label={`${left} of ${max} lives`}
      >
        {"♥".repeat(left)}
        {"♡".repeat(Math.max(0, max - left))}
      </span>
    </span>
  );
};

// A player who is out is greyed by colour, which stays readable; one who left fades as before,
// and both at once would not be.
const rowClass = (state: PlayerState, isSelf: boolean) =>
  (state?.out && !state.absent
    ? "player-stat-row player-out"
    : "player-stat-row") + (isSelf ? " player-stat-row--self" : "");

/** The recent answers, or what a mode says of the open round instead. */
const Marks = ({
  state,
  progress
}: {
  state: PlayerState;
  progress: string | undefined;
}) =>
  progress ? (
    <span className="player-progress">{progress}</span>
  ) : (
    <div className="answer-dot-row">{recentDots(state)}</div>
  );

interface PlayerStatRowProps {
  username: string;
  state: PlayerState;
  picture: string | undefined;
  badge?: Badge;
  isSelf: boolean;
  showScore: boolean;
  onReport: (username: string) => void;
  /** The time of a Quick Draw round's fastest correct answer, on its player's row. */
  firstIn?: string;
  /** The lives each player started with, in a Last Meme Standing match. */
  maxLives?: number;
  /** Takes the place of the answer dots while a mode has something to say. */
  progress?: string;
}

const PlayerStatRow: React.FC<PlayerStatRowProps> = ({
  username,
  state,
  picture,
  badge,
  isSelf,
  showScore,
  onReport,
  firstIn,
  maxLives,
  progress
}) => (
  <motion.div
    layout
    className={rowClass(state, isSelf)}
    initial={{ opacity: 0 }}
    animate={{ opacity: state?.absent ? 0.5 : 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.3 }}
  >
    <div className="player-name-with-avatar">
      <PlayerAvatar
        username={username}
        shown={state?.absent ? `${username} (left)` : username}
        picture={picture}
        badge={badge}
        ready={state?.ready}
        isSelf={isSelf}
      />
      {!isSelf && <ReportButton onClick={() => onReport(username)} />}
    </div>
    {showScore && <span className="player-score">{state.score ?? 0}</span>}
    <Marks state={state} progress={progress} />
    <FirstIn time={firstIn} />
    <Lives state={state} max={maxLives} />
  </motion.div>
);

export default PlayerStatRow;

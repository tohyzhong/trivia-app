import React from "react";
import { motion } from "framer-motion";
import type { RoundView } from "./roundView";

interface RoundTimerProps {
  view: RoundView;
  answerRevealed: boolean;
}

/** The countdown bar, and who the round still waits for once the player's own time is up. */
const RoundTimer: React.FC<RoundTimerProps> = ({ view, answerRevealed }) => (
  <>
    <div className="question-timer-container">
      <div className="question-timer-border">
        <motion.div
          key={`timer-${answerRevealed}`}
          className="question-timer"
          style={{ width: `${view.barPercent}%` }}
        />
        <div className="numeric-timer">
          {(view.timeLeftMs / 1000).toFixed(1)}s
        </div>
      </div>
      {view.readingPercent > 0 && (
        // The bar empties from its right end, so the reading time is there.
        <div
          className="question-timer-reading"
          style={
            {
              "--reading-share": view.readingPercent / 100
            } as React.CSSProperties
          }
          aria-hidden="true"
        />
      )}
    </div>
    {view.readingMs && !answerRevealed ? (
      <p className="round-reading">
        Reading time: {view.readingMs / 1000} s. Speed points start after it.
      </p>
    ) : null}
    {view.waitingOn && (
      <p className="round-waiting">
        <span role="status">
          Time's up: waiting for {view.waitingOn.count} other player
          {view.waitingOn.count === 1 ? "" : "s"} using Add Time
        </span>{" "}
        <span>({view.waitingOn.secondsLeft}s)</span>
      </p>
    )}
  </>
);

export default RoundTimer;

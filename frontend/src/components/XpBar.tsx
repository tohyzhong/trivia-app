import React from "react";
import { xpOfLevel } from "../utils/formatXp";
import "../styles/XpBar.css";

interface XpBarProps {
  level: number;
  /** XP earned toward the next level; a fraction of a point is not shown. */
  xp: number;
  xpToNext: number;
  /** What happened to the level, beside its number. */
  note?: React.ReactNode;
}

/** The level, how far it is to the next one in figures, and the same as a bar. */
const XpBar: React.FC<XpBarProps> = ({ level, xp, xpToNext, note }) => {
  const shown = Math.floor(xp);
  // No cost, no share of it: the bar stays empty, and never runs past its track.
  const share = xpToNext
    ? Math.min(100, Math.max(0, (100 * shown) / xpToNext))
    : 0;
  return (
    <div className="xp">
      <div className="xp-figures">
        <strong>Level {level}</strong>
        {note}
        <span className="xp-count">{xpOfLevel(xp, xpToNext)}</span>
      </div>
      <div
        className="xp-track"
        role="progressbar"
        aria-label={`XP in level ${level}`}
        aria-valuenow={shown}
        aria-valuemin={0}
        aria-valuemax={xpToNext}
      >
        <div className="xp-fill" style={{ width: `${share.toFixed(1)}%` }} />
      </div>
    </div>
  );
};

export default XpBar;

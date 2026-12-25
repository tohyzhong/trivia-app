import React from "react";
import type { MatchXp } from "../../../types/lobby";
import { xpGain } from "../../../utils/formatXp";
import XpBar from "../../XpBar";

/** What the match earned: the XP, where the level stands after it and what a level-up paid. */
const XpSummary: React.FC<{ xp: MatchXp }> = ({
  xp: { gained, level, xp, xpToNext, levelUps, levelCoins }
}) => (
  <section className="results-xp" aria-label="Experience">
    <strong className="results-xp-gained">{xpGain(gained)}</strong>
    <XpBar
      level={level}
      xp={xp}
      xpToNext={xpToNext}
      note={
        levelUps.length > 0 && (
          <strong className="results-level-up">
            ▲ Level up! +{levelCoins} coins
          </strong>
        )
      }
    />
  </section>
);

export default XpSummary;

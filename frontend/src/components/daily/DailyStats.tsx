import React from "react";
import type { DailyReply } from "./daily";

/** The account's streak and how many guesses its wins took. */
const DailyStats: React.FC<{ record: NonNullable<DailyReply["daily"]> }> = ({
  record: { streak, best, played, dist }
}) => {
  const most = Math.max(1, ...dist);

  return (
    <section className="daily-card daily-stats" aria-label="Your record">
      <p className="daily-totals">
        <span>
          Streak <b>{streak}</b>
        </span>
        <span>
          Best <b>{best}</b>
        </span>
        <span>
          Played <b>{played}</b>
        </span>
      </p>
      <ul aria-label="Guess distribution">
        {dist.map((wins, index) => (
          <li key={index}>
            <span>
              {index + 1}
              <span className="daily-sr">
                {index === 0 ? " guess: " : " guesses: "}
              </span>
            </span>
            <i
              aria-hidden="true"
              style={{ width: `${(wins / most) * 100}%` }}
            />
            <span className="daily-count">{wins}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default DailyStats;

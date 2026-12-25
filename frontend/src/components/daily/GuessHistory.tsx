import React from "react";
import { MAX_GUESSES, verdictOf, type DailyReply } from "./daily";

/** One row for each of the six guesses; the unused ones show on a wide screen only. */
const GuessHistory: React.FC<{ reply: DailyReply }> = ({ reply }) => (
  <ol className="daily-guesses" aria-label="Your guesses">
    {Array.from({ length: MAX_GUESSES }, (_, index) => {
      const guess = reply.guesses[index];
      if (!guess) return <li key={index} className="daily-guess empty" />;
      const { kind, mark, word } = verdictOf(reply, index);
      return (
        <li key={index} className={`daily-guess ${kind}`}>
          <span className="daily-mark" aria-hidden="true">
            {mark}
          </span>
          <span className="daily-guess-text">{guess.text}</span>
          <span className="daily-verdict">{word}</span>
        </li>
      );
    })}
  </ol>
);

export default GuessHistory;

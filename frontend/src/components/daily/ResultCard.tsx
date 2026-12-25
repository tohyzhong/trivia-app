import React, { useEffect, useRef } from "react";
import type { DailyReply } from "./daily";

interface ResultCardProps {
  reply: DailyReply;
  /** The puzzle just ended on this screen: the focus moves here from the guess box that left. */
  takeFocus: boolean;
}

/** The answer of a finished puzzle and how the player did. */
const ResultCard: React.FC<ResultCardProps> = ({ reply, takeFocus }) => {
  const card = useRef<HTMLElement>(null);
  const won = reply.status === "won";
  const count = reply.guesses.length;

  useEffect(() => {
    if (takeFocus) card.current?.focus();
  }, [takeFocus]);

  return (
    <section
      ref={card}
      tabIndex={-1}
      aria-label="Result"
      className={`daily-card daily-answer ${won ? "daily-right" : "daily-wrong"}`}
    >
      <span>The meme was</span>
      <strong>
        <span aria-hidden="true">{won ? "✓ " : "✗ "}</span>
        {reply.answer}
      </strong>
      <span>
        {won
          ? `Solved in ${count} ${count === 1 ? "guess" : "guesses"}`
          : "Not solved"}
      </span>
    </section>
  );
};

export default ResultCard;

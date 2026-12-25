import React from "react";
import { Link } from "react-router-dom";
import type { DailyReply } from "./daily";
import "../../styles/ActionButton.css";

interface NextPuzzleProps {
  reply: DailyReply;
  guessed: boolean;
  /** Seconds to the end of the puzzle's day; null while the server's time is not known. */
  left: number | null;
}

/** What a day that has ended means for the puzzle on screen, if anything. */
const endOfDayNote = ({ daily, status }: DailyReply, guessed: boolean) => {
  const playing = status === "playing";
  // A play that runs past its day does not count for the streak.
  if (daily && (playing || guessed))
    return "This puzzle's day has ended (midnight UTC), so it does not change your streak.";
  return playing ? "This puzzle's day has ended (midnight UTC)." : null;
};

/** The time to the next puzzle; once the day of the one on screen is over, the way to today's. */
const NextPuzzle: React.FC<NextPuzzleProps> = ({ reply, guessed, left }) => {
  if (left === null) return null;
  if (left > 0)
    return (
      <p className="daily-countdown" role="timer">
        Next puzzle in{" "}
        <b>{new Date(left * 1000).toISOString().slice(11, 19)}</b>
      </p>
    );

  const note = endOfDayNote(reply, guessed);
  return (
    <>
      {note && <p className="daily-card">{note}</p>}
      <Link className="action-button primary" to="/daily">
        Play today&apos;s puzzle
      </Link>
    </>
  );
};

export default NextPuzzle;

import React from "react";
import QuestionPicture from "../picture/QuestionPicture";
import { API_URL } from "../../utils/api";
import "../../styles/daily.css";
import AccountPrompt from "./AccountPrompt";
import { MAX_GUESSES, verdictOf, type DailyReply } from "./daily";
import DailyStats from "./DailyStats";
import GuessForm from "./GuessForm";
import GuessHistory from "./GuessHistory";
import NextPuzzle from "./NextPuzzle";
import ResultCard from "./ResultCard";
import ShareCard from "./ShareCard";
import Unavailable from "./Unavailable";
import { useDailyPuzzle } from "./useDailyPuzzle";
import { useSecondsLeft } from "./useSecondsLeft";

/** The picture as far as the server has opened it; its description never gives the answer away. */
const StagePicture: React.FC<{ reply: DailyReply }> = ({
  reply: { date, stage, status }
}) => (
  <div className="daily-stage">
    <QuestionPicture
      stored={`${API_URL}/api/daily/${date}/stage/${stage}`}
      alt={
        status === "playing"
          ? `The meme, hidden: stage ${stage} of ${MAX_GUESSES}`
          : "The whole meme"
      }
      retry="Try the picture again"
    />
  </div>
);

interface PuzzleProps {
  reply: DailyReply;
  puzzle: ReturnType<typeof useDailyPuzzle>;
  left: number | null;
  /** The day ended under an unfinished puzzle: no more guesses from this screen. */
  closed: boolean;
}

/** The picture, the guesses, and the guess box or the result. */
const Puzzle: React.FC<PuzzleProps> = ({ reply, puzzle, left, closed }) => {
  const playing = reply.status === "playing";
  const last = reply.guesses.length - 1;

  return (
    <section className="daily-main">
      <h1>Daily Meme #{reply.number}</h1>
      {playing ? (
        <div className="daily-progress">
          <strong>
            Guess {reply.guesses.length + 1} / {MAX_GUESSES}
          </strong>
          {reply.daily && (
            <span>
              Streak {reply.daily.streak}{" "}
              {reply.daily.streak === 1 ? "day" : "days"}
            </span>
          )}
        </div>
      ) : (
        <ResultCard reply={reply} takeFocus={puzzle.guessed} />
      )}
      <StagePicture reply={reply} />
      <GuessHistory reply={reply} />
      <p className="daily-sr" role="status">
        {puzzle.guessed &&
          `${reply.guesses[last].text}: ${verdictOf(reply, last).word}`}
      </p>
      {playing && puzzle.refused && <p role="alert">{puzzle.refused}</p>}
      {closed ? (
        <NextPuzzle reply={reply} guessed={puzzle.guessed} left={left} />
      ) : (
        playing && (
          <GuessForm
            busy={puzzle.busy}
            onGuess={(text, accepted) =>
              puzzle.guess(reply.date, text, accepted)
            }
          />
        )
      )}
    </section>
  );
};

/** The record, the way to share and what comes next, beside the puzzle. */
const Side: React.FC<Omit<PuzzleProps, "puzzle"> & { guessed: boolean }> = ({
  reply,
  left,
  closed,
  guessed
}) => (
  <aside className="daily-side">
    {reply.share && <ShareCard text={reply.share} />}
    {reply.daily && <DailyStats record={reply.daily} />}
    {!closed && <NextPuzzle reply={reply} guessed={guessed} left={left} />}
    <AccountPrompt account={!!reply.daily} />
  </aside>
);

// A day that ends under an unfinished puzzle takes no more guesses from this screen. A past day
// opened by its date stays playable for an account; "today" and a guest's play do not.
const isClosed = (reply: DailyReply, day: string, left: number | null) =>
  reply.status === "playing" &&
  left !== null &&
  left <= 0 &&
  (day === "today" || !reply.daily);

const DailyPage: React.FC<{ day: string }> = ({ day }) => {
  const puzzle = useDailyPuzzle(day);
  const { reply, failed, gone } = puzzle;
  const left = useSecondsLeft(reply?.date);
  // A puzzle that is gone leaves the screen; a failed read of one on screen does not.
  const stopped = failed && (gone || !reply) ? failed : null;

  if (stopped)
    return (
      <div className="daily">
        <Unavailable error={stopped} gone={gone} onRetry={puzzle.load} />
      </div>
    );
  if (!reply)
    return (
      <div className="daily">
        <p role="status">Loading.</p>
      </div>
    );
  const closed = isClosed(reply, day, left);

  return (
    <div className={`daily ${reply.status === "playing" ? "" : "done"}`}>
      <Puzzle reply={reply} puzzle={puzzle} left={left} closed={closed} />
      <Side
        reply={reply}
        left={left}
        closed={closed}
        guessed={puzzle.guessed}
      />
    </div>
  );
};

export default DailyPage;

import React, { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { LuUser } from "react-icons/lu";
import { setError } from "../../../redux/errorSlice";
import { RootState } from "../../../redux/store";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { api } from "../../../utils/api";
import type { OwnSelection, TwentyQState } from "../../../types/lobby";
import { TWENTYQ_GUESSES, TWENTYQ_QUESTIONS } from "../gamelobby/gameRules";
import KnowledgeHeader from "./KnowledgeHeader";
import TwentyQEntry from "./TwentyQEntry";
import TwentyQLog from "./TwentyQLog";
import TwentyQReveal from "./TwentyQReveal";
import { useLatestAnswer } from "./useLatestAnswer";
import { takeFocus } from "./takeFocus";
import type { RoundProps } from "./roundProps";
import "../../../styles/twentyq.css";

interface TwentyQRoundProps extends Pick<
  RoundProps,
  | "lobbyId"
  | "currentQuestion"
  | "totalQuestions"
  | "answerRevealed"
  | "playerStates"
  | "renderActions"
  | "onOwnSelection"
> {
  twentyq: TwentyQState;
  /** The meme's name, sent once the round is closed. */
  answer?: string;
  /** What this player has guessed this round, as the server told this player alone. */
  ownGuesses?: string[];
}

// Two guesses that read the same are one.
const fold = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** The hidden meme and how many questions are left to find it. */
const Status: React.FC<{ left: number }> = ({ left }) => (
  <div className="twentyq-status">
    <div className="twentyq-mystery" role="img" aria-label="Hidden meme">
      <LuUser aria-hidden="true" />
    </div>
    <div className="twentyq-count">
      <span>Questions left</span>
      <strong>{`${left} / ${TWENTYQ_QUESTIONS}`}</strong>
      <div className="twentyq-bar" aria-hidden="true">
        <div style={{ width: `${(left / TWENTYQ_QUESTIONS) * 100}%` }} />
      </div>
    </div>
  </div>
);

/** Whether the player is done or how many guesses remain, and what they have tried. */
const Guesses: React.FC<{
  solved?: { left: number };
  remaining: number;
  tried: string[];
}> = ({ solved, remaining, tried }) => {
  const note = useRef<HTMLParagraphElement>(null);
  const done = !!solved;
  // Solving closes both boxes, and with them whatever held the focus.
  useEffect(() => {
    if (done) takeFocus(note.current);
  }, [done]);

  return (
    <div className="twentyq-footer">
      <p className="twentyq-note" role="status" tabIndex={-1} ref={note}>
        {solved
          ? `You solved it with ${solved.left} questions left.`
          : `Guesses left: ${remaining} of ${TWENTYQ_GUESSES}`}
      </p>
      {tried.length > 0 && (
        <ul className="twentyq-mine" aria-label="Your guesses">
          {tried.map((guess, index) => (
            <li key={index}>{guess}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

type OpenRoundProps = Pick<
  TwentyQRoundProps,
  "lobbyId" | "currentQuestion" | "twentyq" | "onOwnSelection" | "ownGuesses"
>;

/** The hidden meme, the shared log and the two boxes. */
const OpenRound: React.FC<OpenRoundProps> = ({
  lobbyId,
  currentQuestion: round,
  twentyq,
  onOwnSelection,
  ownGuesses = []
}) => {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.user.username);
  const { asked, left, solved, guessCounts, share, askCounts } = twentyq;
  const mine = solved[user];
  const remaining = TWENTYQ_GUESSES - (guessCounts[user] ?? 0);
  // The share the server sent is the same for everyone; what is left of it is this player's.
  const asksLeft = share - (askCounts[user] ?? 0);
  const { latest, say } = useLatestAnswer(asked);
  const toast = (errorMessage: string, success = false) =>
    dispatch(setError({ errorMessage, success }));
  const send = <T,>(path: "ask" | "guess", text: string) =>
    api<T>(`/api/knowledgelobby/${path}/${lobbyId}`, {
      method: "POST",
      body: { round, text },
      fallback: `Could not send your ${path === "ask" ? "question" : "guess"}.`
    });

  const ask = async (text: string) => {
    const reply = await send<{ answer: "yes" | "no" | "can't tell" }>(
      "ask",
      text
    );
    if (reply?.answer) say(text, reply.answer);
  };
  const guess = async (text: string) => {
    if (ownGuesses.some((tried) => fold(tried) === fold(text)))
      return void toast("You already tried that.");
    const reply = await send<{
      correct: boolean;
      ownSelection?: OwnSelection;
    }>("guess", text);
    if (reply.ownSelection) onOwnSelection(reply.ownSelection);
    toast(
      reply.correct ? "You got it!" : "That is not the meme.",
      reply.correct
    );
  };

  return (
    <>
      <Status left={left} />
      <TwentyQLog asked={asked} />
      <p className="twentyq-note" role="status" data-testid="twentyq-latest">
        {latest}
      </p>
      <TwentyQEntry
        label={
          asksLeft <= 0
            ? "You have used your questions"
            : "Ask a yes or no question"
        }
        button="Ask"
        variant="ask"
        disabled={!!mine || left <= 0 || asksLeft <= 0}
        onSend={ask}
      />
      <TwentyQEntry
        label="Guess the meme"
        button="Guess"
        variant="guess"
        disabled={!!mine || remaining <= 0}
        onSend={guess}
      />
      <Guesses solved={mine} remaining={remaining} tried={ownGuesses} />
    </>
  );
};

/** A round of Meme 20 Questions. */
const TwentyQRound: React.FC<TwentyQRoundProps> = ({
  renderActions,
  ...round
}) => {
  const user = useSelector((state: RootState) => state.user.username);
  const phone = useIsPhone();
  const { answerRevealed, playerStates } = round;
  // There is nothing to lock in: an open round has no button of its own.
  const actions = answerRevealed && renderActions(false);

  return (
    <div className="knowledge-question-display">
      <div className="knowledge-question-details twentyq">
        <KnowledgeHeader
          unit="Round"
          currentQuestion={round.currentQuestion}
          totalQuestions={round.totalQuestions}
          answerRevealed={answerRevealed}
          playerStates={playerStates}
          user={user}
        >
          {!phone && actions}
        </KnowledgeHeader>
        {answerRevealed ? (
          <>
            {phone && actions}
            <TwentyQReveal {...round} />
          </>
        ) : (
          <OpenRound {...round} />
        )}
      </div>
    </div>
  );
};

export default TwentyQRound;

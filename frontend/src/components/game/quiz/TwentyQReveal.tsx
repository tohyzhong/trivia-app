import React, { useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import type { PlayerState, TwentyQState } from "../../../types/lobby";
import { TWENTYQ_QUESTIONS } from "../gamelobby/gameRules";
import { takeFocus } from "./takeFocus";

/** A player's guesses, each marked right or wrong in words as well as by its sign. */
const Tries: React.FC<{ guesses?: string[]; left?: number }> = ({
  guesses,
  left
}) => {
  if (!guesses?.length) return <>No guess</>;
  return (
    <ul className="twentyq-tries">
      {guesses.map((guess, i) => {
        // A solver's last guess is the right one: no guess is taken after it.
        const right = left !== undefined && i === guesses.length - 1;
        return (
          <li key={i}>
            <span aria-hidden="true">{right ? "✓" : "✗"}</span>
            <span className="twentyq-hidden">
              {right ? "right: " : "wrong: "}
            </span>
            {guess}
            {/* A phone has no column for it. */}
            {right && <span className="twentyq-left">, {left} left</span>}
          </li>
        );
      })}
    </ul>
  );
};

const RevealRow: React.FC<{
  name: string;
  state: PlayerState;
  twentyq: TwentyQState;
}> = ({ name, state, twentyq }) => {
  const solved = twentyq.solved[name];
  const points = state.correctScore ?? 0;
  return (
    <tr className={solved ? "twentyq-solver" : undefined}>
      <th scope="row">{name}</th>
      <td>
        <Tries guesses={twentyq.guesses?.[name]} left={solved?.left} />
      </td>
      <td>{solved?.left ?? "-"}</td>
      <td>{points > 0 ? `+${points}` : points}</td>
    </tr>
  );
};

/** The closed round: the meme, then everyone's guesses and points. */
const TwentyQReveal: React.FC<{
  answer?: string;
  twentyq: TwentyQState;
  playerStates: Record<string, PlayerState>;
}> = ({ answer, twentyq, playerStates }) => {
  const user = useSelector((state: RootState) => state.user.username);
  const line = useRef<HTMLDivElement>(null);
  // The boxes of the open round are gone: a keyboard reader lands on the meme's name.
  useEffect(() => takeFocus(line.current), []);
  const rows = Object.entries(playerStates).sort(
    ([, a], [, b]) => (b.correctScore ?? 0) - (a.correctScore ?? 0)
  );

  return (
    <>
      <div className="twentyq-answer-line" tabIndex={-1} ref={line}>
        <span>The meme was</span>
        <strong>{answer}</strong>
        <span>
          {`${TWENTYQ_QUESTIONS - twentyq.left} of ${TWENTYQ_QUESTIONS} questions were used.`}
        </span>
      </div>
      <div className="twentyq-results" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Guesses</th>
              <th scope="col">Left</th>
              <th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, state]) => (
              <RevealRow
                key={name}
                name={name}
                state={state}
                twentyq={twentyq}
              />
            ))}
          </tbody>
        </table>
      </div>
      <p className="twentyq-note">
        {`Your round score: ${playerStates[user]?.correctScore ?? 0}. A correct guess scores 100 + 5 for each question left.`}
      </p>
    </>
  );
};

export default TwentyQReveal;

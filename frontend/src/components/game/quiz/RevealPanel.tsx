import React from "react";
import { useVisibleText } from "../../../hooks/useVisibleText";
import { pictureProps } from "../../../utils/pictureSrc";
import type { PlayerState } from "../../../types/lobby";
import VerdictMark from "./VerdictMark";
import { markOf } from "./livesView";
import ReportQuestion from "./ReportQuestion";
import { quickDrawPlaces } from "../quickDrawPlaces";
import "./RevealPanel.css";
import "../../../styles/quickdraw.css";

/** A typed question's correct answer, in full, and who contributed the question. */
export const CorrectAnswer: React.FC<{
  answer: string;
  createdBy?: string;
}> = ({ answer, createdBy }) => {
  const visibleText = useVisibleText();

  return (
    <section className="reveal-key" aria-label="Correct answer">
      <span className="reveal-muted">Correct answer</span>
      <strong>
        <span aria-hidden="true">✓ </span>
        {visibleText(answer)}
      </strong>
      {createdBy && (
        <span className="reveal-muted">Contributed by: {createdBy}</span>
      )}
    </section>
  );
};

interface RevealPanelProps {
  round: number;
  playerStates: Record<string, PlayerState>;
  profilePictures: { [username: string]: string };
  // A classic question's options: a pick there is an option's number.
  options?: string[];
  // A team earns its points together, so no player has any of their own.
  team: boolean;
  // Quick Draw names the order the correct players came in.
  quickDraw?: boolean;
}

/** What the server says of a player's answer: right, wrong, nearly right, or none. */
const Answer: React.FC<{
  text: string;
  correct: boolean;
  near?: boolean;
}> = ({ text, correct, near }) => {
  const verdict = correct ? "correct" : near ? "close" : "wrong";

  return (
    <span className={`reveal-answer reveal-${verdict}`}>
      {verdict !== "close" && <VerdictMark correct={correct} />}{" "}
      <span>{text}</span>
      {verdict === "close" && <span> ≈ Close</span>}
    </span>
  );
};

/** A player's name, with their place among a Quick Draw round's correct answers. */
const Name = ({ username, place }: { username: string; place?: string }) => (
  <span className="reveal-name">
    {username}
    {place && <span className="place-badge">{place}</span>}
  </span>
);

/** A pick as text: an option's text on a classic question, else the pick as it came. */
const pickText = (selectedOption: unknown, options?: string[]) =>
  options?.[Number(selectedOption) - 1] ?? String(selectedOption);

// Everyone who was in the round, fastest first: a player who had gone out before it has no mark.
const rowsOf = (playerStates: Record<string, PlayerState>, round: number) =>
  Object.entries(playerStates)
    .filter(([, state]) => !state.out || markOf(state, round) !== undefined)
    .sort(
      ([, a], [, b]) =>
        (a.answerTimeMs ?? Infinity) - (b.answerTimeMs ?? Infinity)
    );

/** Every player's answer, time and points for the round that just closed, fastest first. */
const RevealPanel: React.FC<RevealPanelProps> = ({
  round,
  playerStates,
  profilePictures,
  options,
  team,
  quickDraw
}) => {
  const places = quickDraw ? quickDrawPlaces(playerStates) : {};
  const visibleText = useVisibleText();
  const rows = rowsOf(playerStates, round);

  return (
    // Focusable, so that a keyboard can scroll a long list.
    <div
      className={`reveal-panel ${team ? "reveal-team" : ""}`}
      role="group"
      aria-label="Round answers"
      tabIndex={0}
    >
      <div
        className="reveal-row reveal-heading reveal-muted"
        aria-hidden="true"
      >
        <span className="reveal-player">Player</span>
        <span>Answer</span>
        <span className="reveal-number">Time</span>
        {!team && <span className="reveal-number">Points</span>}
      </div>
      <ul aria-label="Answers">
        {rows.map(([username, state]) => {
          const { selectedOption, answerTimeMs, streakBonus = 0 } = state;
          const answered = answerTimeMs !== undefined;
          const left = state.absent === true;

          return (
            <li className="reveal-row" key={username}>
              <img {...pictureProps(profilePictures[username])} alt="" />
              {/* One box, so that a phone stacks the name over the answer beside the picture. */}
              <div className="reveal-who">
                <Name username={username} place={places[username]} />
                <span className="reveal-line">
                  {left ? (
                    <span className="reveal-answer reveal-muted">(left)</span>
                  ) : answered ? (
                    <Answer
                      text={visibleText(pickText(selectedOption, options))}
                      correct={markOf(state, round) === "correct"}
                      near={state.near}
                    />
                  ) : (
                    <span className="reveal-answer reveal-muted">
                      (no answer)
                    </span>
                  )}
                  <span className="reveal-number">
                    <span className="reveal-sr">Time: </span>
                    {answered ? `${(answerTimeMs / 1000).toFixed(1)} s` : "-"}
                  </span>
                </span>
              </div>
              {!team && !left && (
                <span className="reveal-number reveal-points">
                  <span className="reveal-sr">Points: </span>
                  <b>+{(state.correctScore ?? 0) + streakBonus}</b>
                  {streakBonus > 0 && (
                    <span className="reveal-muted">+{streakBonus} streak</span>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

/** The round's answers, then the way to report its question. */
const RevealWithReport: React.FC<RevealPanelProps> = (props) => (
  <>
    <RevealPanel {...props} />
    <ReportQuestion />
  </>
);

export default RevealWithReport;

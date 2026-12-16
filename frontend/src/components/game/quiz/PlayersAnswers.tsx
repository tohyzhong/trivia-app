import React from "react";
import defaultAvatar from "../../../assets/default-avatar.jpg";
import type { PlayerState } from "../../../types/lobby";
import { useIsPhone } from "../../../hooks/useIsPhone";
import VerdictMark from "./VerdictMark";

interface PlayersAnswersProps {
  playerStates: Record<string, PlayerState>;
  profilePictures: { [username: string]: string };
  round: number;
}

/** Every player's typed answer once the round is revealed: green when the server marked it correct, red otherwise. */
const PlayersAnswers: React.FC<PlayersAnswersProps> = ({
  playerStates,
  profilePictures,
  round
}) => {
  const phone = useIsPhone();

  return (
    <div className="players-display">
      {Object.entries(playerStates).map(([username, state]) => {
        const correct = state.answerHistory?.[round] === "correct";
        return (
          <div className="player-display-item" key={username}>
            <img
              src={profilePictures[username] || defaultAvatar}
              alt={username}
            />
            <div
              className="speech-bubble"
              style={
                {
                  "--bg-color": correct
                    ? "var(--color-green)"
                    : "var(--color-red)",
                  color: "white"
                } as React.CSSProperties
              }
            >
              {state.selectedOption === ""
                ? "(no answer)"
                : state.selectedOption}
            </div>
            {phone && <VerdictMark correct={correct} />}
          </div>
        );
      })}
    </div>
  );
};

export default PlayersAnswers;

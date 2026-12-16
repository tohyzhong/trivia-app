import React from "react";
import defaultAvatar from "../../../assets/default-avatar.jpg";
import type { PlayerState } from "../../../types/lobby";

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
}) => (
  <div className="players-display">
    {Object.entries(playerStates).map(([username, state]) => (
      <div className="player-display-item" key={username}>
        <img src={profilePictures[username] || defaultAvatar} alt={username} />
        <div
          className="speech-bubble"
          style={
            {
              "--bg-color":
                state.answerHistory?.[round] === "correct"
                  ? "var(--color-green)"
                  : "var(--color-red)",
              color: "white"
            } as React.CSSProperties
          }
        >
          {state.selectedOption === "" ? "(no answer)" : state.selectedOption}
        </div>
      </div>
    ))}
  </div>
);

export default PlayersAnswers;

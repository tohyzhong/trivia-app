import React from "react";

interface LobbyDetailsProps {
  lobbyId: string;
  host: string;
  onLeave: () => void;
}

/** The leave button and which lobby this is. */
const LobbyDetails: React.FC<LobbyDetailsProps> = ({
  lobbyId,
  host,
  onLeave
}) => (
  <div className="question-display-lobby-details">
    <button className="leave-button" onClick={onLeave}>
      Leave
    </button>
    <p>Lobby ID: {lobbyId}</p>
    <p>Host: {host}</p>
  </div>
);

export default LobbyDetails;

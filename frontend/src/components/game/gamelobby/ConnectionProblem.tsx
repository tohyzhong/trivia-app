import React from "react";
import "../../../styles/LobbyNotFound.css";

interface Props {
  onRetry: () => void;
}

const ConnectionProblem: React.FC<Props> = ({ onRetry }) => (
  <div className="lobby-not-found-container">
    <h1 className="lobby-not-found-title">Can&apos;t reach the game server</h1>
    <p className="lobby-not-found-message">
      The connection to the game could not be made. Check your connection, or
      try again in a moment.
    </p>
    <button onClick={onRetry} className="lobby-not-found-button">
      Retry
    </button>
  </div>
);

export default ConnectionProblem;

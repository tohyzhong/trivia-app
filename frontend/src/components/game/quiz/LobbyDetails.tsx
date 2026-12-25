import React from "react";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { useBusy } from "../../../hooks/useBusy";
import { useLeaveLobby } from "../../../hooks/useLeaveLobby";

interface LobbyDetailsProps {
  lobbyId: string;
  host: string;
  round: number;
  rounds: number;
  onLeft: () => void;
}

/** The leave button and which lobby this is; on a phone, the top bar's title as well. */
const LobbyDetails: React.FC<LobbyDetailsProps> = ({
  lobbyId,
  host,
  round,
  rounds,
  onLeft
}) => {
  const leave = useLeaveLobby(lobbyId, onLeft);
  const { run } = useBusy();
  const phone = useIsPhone();

  return (
    <div className="question-display-lobby-details">
      {phone && (
        <p className="phone-title">
          Question {round} / {rounds}
        </p>
      )}
      <button className="leave-button" onClick={() => run(leave)}>
        Leave
      </button>
      <p>Lobby ID: {lobbyId}</p>
      <p>Host: {host}</p>
    </div>
  );
};

export default LobbyDetails;

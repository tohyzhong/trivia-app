import React from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import FoldToggle, { type Fold } from "./FoldToggle";

// The most players the server lets into a lobby.
const MAX_PLAYERS = 10;

export const InviteLinkButton = ({ lobbyId }: { lobbyId: string }) => {
  const dispatch = useDispatch();

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/play/join/${lobbyId}`
      );
      dispatch(
        setError({ errorMessage: "Invite Link Copied!", success: true })
      );
    } catch {
      dispatch(
        setError({
          errorMessage: "Could not copy the invite link.",
          success: false
        })
      );
    }
  };

  return (
    <button className="invite-link" onClick={copyInviteLink}>
      Copy Invite Link
    </button>
  );
};

interface PlayersHeaderProps {
  lobbyId: string;
  gameType: string;
  players: number;
  fold?: Fold;
}

/** The panel's title, with the invite link for a lobby others can join. */
const PlayersHeader: React.FC<PlayersHeaderProps> = ({
  lobbyId,
  gameType,
  players,
  fold
}) => {
  const solo = gameType.includes("solo");

  // On a phone the link sits above the panels, and the title row folds the list.
  if (fold) {
    return (
      <div className="fold-head">
        <h1>Players</h1>
        <span className="player-count">
          {solo ? players : `${players} / ${MAX_PLAYERS}`}
        </span>
        <FoldToggle label="Players" {...fold} />
      </div>
    );
  }
  if (solo) {
    return (
      <div className="game-lobby-users-header-solo">
        <h1>Players</h1>
      </div>
    );
  }
  return (
    <div className="game-lobby-users-header">
      <h1>Players</h1>
      <InviteLinkButton lobbyId={lobbyId} />
    </div>
  );
};

export default PlayersHeader;

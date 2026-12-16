import React from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";

interface PlayersHeaderProps {
  lobbyId: string;
  gameType: string;
}

/** The panel's title, with the invite link for a lobby others can join. */
const PlayersHeader: React.FC<PlayersHeaderProps> = ({ lobbyId, gameType }) => {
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

  if (gameType.includes("solo")) {
    return (
      <div className="game-lobby-users-header-solo">
        <h1>Players</h1>
      </div>
    );
  }
  return (
    <div className="game-lobby-users-header">
      <h1>Players</h1>
      <button className="invite-link" onClick={copyInviteLink}>
        Copy Invite Link
      </button>
    </div>
  );
};

export default PlayersHeader;

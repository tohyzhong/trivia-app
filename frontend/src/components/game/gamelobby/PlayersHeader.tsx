import React from "react";
import FoldToggle, { type Fold } from "./FoldToggle";
import InviteCard from "./InviteCard";

// The most players the server lets into a lobby.
const MAX_PLAYERS = 10;

interface PlayersHeaderProps {
  lobbyId: string;
  code?: string;
  gameType: string;
  players: number;
  fold?: Fold;
}

/** The panel's title, with the ways to invite for a lobby others can join. */
const PlayersHeader: React.FC<PlayersHeaderProps> = ({
  lobbyId,
  code,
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
  return (
    <>
      <div className="game-lobby-users-header-solo">
        <h1>Players</h1>
      </div>
      {!solo && <InviteCard lobbyId={lobbyId} code={code} />}
    </>
  );
};

export default PlayersHeader;

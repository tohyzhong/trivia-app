import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import defaultAvatar from "../../../assets/default-avatar.jpg";

import ReportUser from "./ReportUser";
import PlayersHeader from "./PlayersHeader";
import LobbyUserRow from "./LobbyUserRow";
import { useLobbyActions } from "./useLobbyActions";

interface GameUsersProps {
  lobbyId: string;
  usernames: { [key: string]: { [key: string]: boolean | string } };
  profilePictures: { [key: string]: string };
  joinRequests: { [key: string]: { [key: string]: boolean | string } };
  gameType: string;
  handleLeave: () => void;
  host?: string;
}

const GameUsers: React.FC<GameUsersProps> = (props) => {
  const {
    lobbyId,
    usernames,
    profilePictures,
    joinRequests,
    gameType,
    handleLeave,
    host
  } = props;
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const { busy, ready, start, leave, approve, removePlayer } = useLobbyActions(
    lobbyId,
    gameType,
    handleLeave
  );
  const [reported, setReported] = useState<string | null>(null);

  const alreadyIn = Object.keys(usernames || {});

  return (
    <div className="game-lobby-users">
      <PlayersHeader lobbyId={lobbyId} gameType={gameType} />

      {reported !== null && (
        <ReportUser
          username={reported}
          setActive={() => setReported(null)}
          lobbyId={lobbyId}
        />
      )}

      <div className="game-lobby-users-list">
        {[
          ...Object.keys(usernames ?? {}),
          ...Object.keys(joinRequests ?? {})
        ].map((username, index) => (
          <LobbyUserRow
            key={username + index}
            username={username}
            picture={String(
              profilePictures?.[username] ||
                joinRequests?.[username]?.profilePicture ||
                defaultAvatar
            )}
            isPending={!alreadyIn.includes(username)}
            isReady={usernames[username]?.ready || false}
            host={host}
            loggedInUser={loggedInUser}
            busy={busy}
            onReport={setReported}
            onApprove={approve}
            onRemove={removePlayer}
          />
        ))}
      </div>
      <div className="game-lobby-buttons">
        <button className="leave-button" disabled={busy} onClick={leave}>
          Leave
        </button>
        <button className="ready-button" disabled={busy} onClick={ready}>
          Ready
        </button>
        {loggedInUser === host && (
          <button className="start-button" disabled={busy} onClick={start}>
            Start
          </button>
        )}
      </div>
    </div>
  );
};

export default GameUsers;

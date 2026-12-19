import React, { useState } from "react";
import { createPortal } from "react-dom";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";

import ReportUser from "./ReportUser";
import PlayersHeader from "./PlayersHeader";
import LobbyUserRow from "./LobbyUserRow";
import { useLobbyActions } from "./useLobbyActions";
import { useStartCheck } from "./useStartCheck";
import UnsavedSettingsDialog from "./UnsavedSettingsDialog";
import type { SettingsDraft } from "./useSettingsDraft";
import type { Fold } from "./FoldToggle";

interface Slots {
  leave: HTMLElement;
  play: HTMLElement;
}

/** Leave, Ready and Start: under the panel, or apart where a phone reads them. */
const LobbyButtons: React.FC<{
  busy: boolean;
  canStart: boolean;
  onLeave: () => void;
  onReady: () => void;
  onStart: () => void;
  startButton: React.Ref<HTMLButtonElement>;
  slots?: Slots;
}> = ({ busy, canStart, onLeave, onReady, onStart, startButton, slots }) => {
  const leave = (
    <button className="leave-button" disabled={busy} onClick={onLeave}>
      Leave
    </button>
  );
  const play = (
    <>
      <button className="ready-button" disabled={busy} onClick={onReady}>
        Ready
      </button>
      {canStart && (
        <button
          ref={startButton}
          className="start-button"
          disabled={busy}
          onClick={onStart}
        >
          Start
        </button>
      )}
    </>
  );
  if (slots) {
    return (
      <>
        {createPortal(leave, slots.leave)}
        {createPortal(play, slots.play)}
      </>
    );
  }
  return (
    <div className="game-lobby-buttons">
      {leave}
      {play}
    </div>
  );
};

interface GameUsersProps {
  lobbyId: string;
  code?: string;
  usernames: { [key: string]: { [key: string]: boolean | string } };
  profilePictures: { [key: string]: string };
  joinRequests: { [key: string]: { [key: string]: boolean | string } };
  gameType: string;
  draft: SettingsDraft;
  handleLeave: () => void;
  host?: string;
  fold?: Fold;
  // Places outside the panel where a phone reads the lobby's buttons.
  slots?: Slots;
}

const GameUsers: React.FC<GameUsersProps> = (props) => {
  const {
    lobbyId,
    code,
    usernames,
    profilePictures,
    joinRequests,
    gameType,
    draft,
    handleLeave,
    host,
    fold,
    slots
  } = props;
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const { busy, ready, start, leave, approve, removePlayer } = useLobbyActions(
    lobbyId,
    gameType,
    handleLeave
  );
  const [reported, setReported] = useState<string | null>(null);
  const check = useStartCheck({ lobbyId, gameType, draft, busy, start });

  const alreadyIn = Object.keys(usernames || {});

  return (
    <div className="game-lobby-users">
      <PlayersHeader
        lobbyId={lobbyId}
        code={code}
        gameType={gameType}
        fold={fold}
        players={alreadyIn.length}
      />

      {reported !== null && (
        <ReportUser
          username={reported}
          setActive={() => setReported(null)}
          lobbyId={lobbyId}
        />
      )}

      <ul
        className="game-lobby-users-list"
        hidden={fold !== undefined && !fold.open}
      >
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
                ""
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
      </ul>
      <LobbyButtons
        busy={busy}
        canStart={loggedInUser === host}
        onLeave={leave}
        onReady={ready}
        onStart={check.onStart}
        startButton={check.startButton}
        slots={slots}
      />
      {check.question && <UnsavedSettingsDialog {...check.question} />}
    </div>
  );
};

export default GameUsers;

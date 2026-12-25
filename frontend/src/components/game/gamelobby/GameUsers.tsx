import React, { useId, useState } from "react";
import { createPortal } from "react-dom";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";

import ReportUser from "./ReportUser";
import PlayersHeader from "./PlayersHeader";
import PlayerList from "./PlayerList";
import { teamShortfall } from "./teams";
import { badgeIn, type Members } from "../../cosmetics/badge";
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
  // The id of the text that says why the lobby cannot start yet.
  blockedBy?: string;
  onLeave: () => void;
  onReady: () => void;
  onStart: () => void;
  startButton: React.Ref<HTMLButtonElement>;
  slots?: Slots;
}> = (props) => {
  const { busy, canStart, onLeave, onReady, onStart, startButton } = props;
  const { blockedBy, slots } = props;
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
          disabled={busy || Boolean(blockedBy)}
          aria-describedby={blockedBy}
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
  // Whether the lobby, as saved, plays in two teams.
  teams?: boolean;
}

const badgeOf = (username: string, players: Members, requests: Members) =>
  badgeIn(players?.[username] ?? requests?.[username]);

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
  const actions = useLobbyActions(lobbyId, gameType, handleLeave);
  const { busy, ready, start, leave, approve, removePlayer } = actions;
  const shortfallId = useId();
  const shortfall = props.teams ? teamShortfall(usernames ?? {}) : null;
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

      <PlayerList
        usernames={usernames}
        joinRequests={joinRequests}
        profilePictures={profilePictures}
        host={host}
        loggedInUser={loggedInUser}
        busy={busy}
        teams={props.teams}
        hidden={fold !== undefined && !fold.open}
        badgeOf={badgeOf}
        onJoin={actions.choose}
        onReport={setReported}
        onApprove={approve}
        onRemove={removePlayer}
      />
      {shortfall && (
        <p className="team-shortfall" id={shortfallId}>
          <span aria-hidden="true">⚠ </span>
          {shortfall}
        </p>
      )}
      <LobbyButtons
        busy={busy}
        canStart={loggedInUser === host}
        blockedBy={shortfall ? shortfallId : undefined}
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

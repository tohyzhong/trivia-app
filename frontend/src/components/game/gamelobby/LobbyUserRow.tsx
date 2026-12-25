import React from "react";
import PlayerLook from "../../cosmetics/PlayerLook";
import type { Badge } from "../../cosmetics/badge";
import LevelTag from "../../LevelTag";
import ReportButton from "./ReportButton";

interface LobbyUserRowProps {
  username: string;
  picture: string;
  badge: Badge;
  isPending: boolean;
  isReady: boolean | string;
  host: string | undefined;
  loggedInUser: string;
  busy: boolean;
  onReport: (username: string) => void;
  onApprove: (username: string) => void;
  onRemove: (username: string, isRejection: boolean) => void;
}

/** What the host can do to this row: answer a join request, or kick a player. */
const HostControls: React.FC<LobbyUserRowProps> = ({
  username,
  isPending,
  host,
  loggedInUser,
  busy,
  onApprove,
  onRemove
}) => {
  if (loggedInUser !== host) return null;
  if (isPending) {
    return (
      <>
        <button
          className="approve-join"
          disabled={busy}
          onClick={() => onApprove(username)}
        >
          Approve
        </button>
        <button
          className="kick-user"
          disabled={busy}
          onClick={() => onRemove(username, true)}
        >
          Reject
        </button>
      </>
    );
  }
  if (username === host) return null;
  return (
    <button
      className="kick-user"
      disabled={busy}
      onClick={() => onRemove(username, false)}
    >
      Kick
    </button>
  );
};

const LobbyUserRow: React.FC<LobbyUserRowProps> = (props) => {
  const { username, picture, isPending, isReady, host, loggedInUser } = props;
  const shown = username === host ? `${username} (Host)` : username;

  return (
    <li
      className={
        isPending ? "game-lobby-user-pending-approval" : "game-lobby-user"
      }
    >
      {/* The label keeps the heading to the name: the picture and title say their own. */}
      <h3 className="username-lobby" aria-label={shown}>
        {/* 48 px: large enough for the numbered star and the title's crest. */}
        <PlayerLook
          name={shown}
          badge={props.badge}
          picture={picture}
          size={48}
        />
        <LevelTag level={props.badge.level} />
        {username !== loggedInUser && (
          <ReportButton onClick={() => props.onReport(username)} />
        )}
        {/* Under the name, so the row is no wider for the host's two buttons. */}
        {isPending && <span className="state-pending">Pending</span>}
      </h3>

      {!isPending && (
        <h3 className={isReady ? "state-ready" : "state-notready"}>
          {isReady ? "Ready" : "Not Ready"}
        </h3>
      )}

      <HostControls {...props} />
    </li>
  );
};

export default LobbyUserRow;

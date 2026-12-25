import React from "react";
import type { Squad } from "../../../types/lobby";
import LobbyUserRow from "./LobbyUserRow";
import { SQUAD_NAMES } from "./teams";
import { badgeIn } from "../../cosmetics/badge";
import type { Badge, Members } from "../../cosmetics/badge";
import "../../../styles/teams.css";

type Users = Record<string, Record<string, boolean | string>>;

interface PlayerListProps {
  usernames: Users;
  joinRequests: Users;
  profilePictures: { [username: string]: string };
  host: string | undefined;
  loggedInUser: string;
  busy: boolean;
  /** Whether the lobby plays in two teams. */
  teams?: boolean;
  hidden: boolean;
  /** The badge each member and requester wears, from the lobby's members. */
  badgeOf: (username: string, players: Members, requests: Members) => Badge;
  onJoin: (team: Squad) => void;
  onReport: (username: string) => void;
  onApprove: (username: string) => void;
  onRemove: (username: string, isRejection: boolean) => void;
}

type Row = (username: string) => React.ReactNode;

/** Each team with the way to join it, and whoever has not chosen below. */
const TeamColumns = ({
  usernames,
  joinRequests,
  loggedInUser,
  busy,
  hidden,
  onJoin,
  row
}: PlayerListProps & { row: Row }) => {
  const names = Object.keys(usernames ?? {});
  const on = (team?: Squad) =>
    names.filter((name) => (usernames[name].team || undefined) === team);
  const mine = usernames?.[loggedInUser]?.team;
  // Join requests are not players yet, so they are listed apart from those still to choose.
  const apart = (label: string, listed: string[]) =>
    listed.length > 0 && (
      <div className="team-waiting">
        <p>{label}</p>
        <ul aria-label={label}>{listed.map(row)}</ul>
      </div>
    );

  return (
    <div className="game-lobby-users-list game-lobby-teams" hidden={hidden}>
      {SQUAD_NAMES.map((team) => (
        <div key={team} className={`team-column team-${team}`}>
          <h2 className="team-heading">
            <span>Team {team}</span>{" "}
            <span>
              {on(team).length}
              <span className="screen-reader-only">
                {on(team).length === 1 ? " player" : " players"}
              </span>
            </span>
          </h2>
          <button
            type="button"
            className="team-join"
            aria-pressed={mine === team}
            disabled={busy}
            onClick={() => mine !== team && onJoin(team)}
          >
            {mine === team ? "✓ Your team" : `Join Team ${team}`}
          </button>
          <ul aria-label={`Team ${team}`}>{on(team).map(row)}</ul>
        </div>
      ))}
      {apart("Not chosen yet", on())}
      {apart("Waiting to join", Object.keys(joinRequests ?? {}))}
    </div>
  );
};

/** The lobby's players and join requests: one list, or grouped by team. */
/** One lobby member or requester, with their badge, picture and buttons. */
const rowOf = (
  props: PlayerListProps,
  alreadyIn: string[],
  username: string
) => {
  const badge =
    props.badgeOf?.(username, usernamesOf(props), joinRequestsOf(props)) ??
    badgeIn(usernamesOf(props)[username] ?? joinRequestsOf(props)[username]);
  return (
    <LobbyUserRow
      key={username}
      username={username}
      badge={badge}
      picture={String(
        props.profilePictures?.[username] ||
          props.joinRequests?.[username]?.profilePicture ||
          ""
      )}
      isPending={!alreadyIn.includes(username)}
      isReady={Boolean(props.usernames[username]?.ready)}
      host={props.host}
      loggedInUser={props.loggedInUser}
      busy={props.busy}
      onReport={props.onReport}
      onApprove={props.onApprove}
      onRemove={props.onRemove}
    />
  );
};

const usernamesOf = (props: PlayerListProps) => props.usernames ?? {};
const joinRequestsOf = (props: PlayerListProps) => props.joinRequests ?? {};

const PlayerList: React.FC<PlayerListProps> = (props) => {
  const { usernames, joinRequests, teams, hidden } = props;
  const alreadyIn = Object.keys(usernames || {});
  const row: Row = (username) => rowOf(props, alreadyIn, username);

  if (teams) return <TeamColumns {...props} row={row} />;
  return (
    <ul className="game-lobby-users-list" hidden={hidden}>
      {[...alreadyIn, ...Object.keys(joinRequests ?? {})].map(row)}
    </ul>
  );
};

export default PlayerList;

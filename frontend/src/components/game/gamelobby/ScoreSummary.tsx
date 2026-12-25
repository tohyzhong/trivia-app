import React from "react";
import { useSelector } from "react-redux";
import { AnimatePresence } from "framer-motion";
import { RootState } from "../../../redux/store";
import PlayerStatRow from "./PlayerStatRow";
import type {
  Averages,
  PlayerState,
  Squad,
  Squads
} from "../../../types/lobby";
import { quickDrawPlaces } from "../quickDrawPlaces";
import { SQUAD_NAMES, shownAverage } from "./teams";
import { badgeIn, type Members } from "../../cosmetics/badge";
import "../../../styles/teams.css";

interface ScoreSummaryProps {
  playerStates: { [username: string]: PlayerState };
  gameType: string | undefined;
  profilePictures: { [username: string]: string } | undefined;
  /** The lobby's members, for what each one wears. */
  players?: Members;
  onReport: (username: string) => void;
  quickDraw?: boolean;
  squads?: Squads;
  /** The server's averages of a finished match, shown in place of ones worked out here. */
  averages?: Averages;
  maxLives?: number;
  progress?: { [username: string]: string };
}

/** One team's heading with its average, over its players. */
const TeamScores = (props: {
  team: Squad;
  members: string[];
  playerStates: { [username: string]: PlayerState };
  settled: number | undefined;
  rows: (names: string[]) => React.ReactNode;
}) => {
  const { team, members, playerStates } = props;
  // While the match runs: a member who left stays in the average, as the server counts it.
  const total = members.reduce(
    (sum, name) => sum + (playerStates[name]?.score ?? 0),
    0
  );
  return (
    <div
      className={`team-scores team-${team}`}
      role="group"
      aria-label={`Team ${team}`}
    >
      <h4 className="team-heading">
        <span>Team {team}</span>
        <span>
          Average {shownAverage(props.settled ?? total / members.length)}
        </span>
      </h4>
      {props.rows(members.filter((name) => playerStates[name]))}
    </div>
  );
};

const ScoreSummary: React.FC<ScoreSummaryProps> = ({
  playerStates,
  gameType,
  profilePictures,
  players,
  onReport,
  quickDraw,
  squads,
  averages,
  maxLives,
  progress
}) => {
  const loggedInUser = useSelector((state: RootState) => state.user.username);

  const places = quickDraw ? quickDrawPlaces(playerStates) : {};
  const fastest = (username: string, { answerTimeMs }: PlayerState) =>
    places[username] === "1st"
      ? `${(answerTimeMs! / 1000).toFixed(1)} s`
      : undefined;

  const rows = (names: string[]) => (
    <AnimatePresence mode="sync">
      {[...names]
        .sort(
          (a, b) => (playerStates[b].score ?? 0) - (playerStates[a].score ?? 0)
        )
        .map((username) => (
          <PlayerStatRow
            key={username}
            username={username}
            state={playerStates[username]}
            picture={profilePictures?.[username]}
            isSelf={username === loggedInUser}
            showScore={!gameType?.includes("coop")}
            onReport={onReport}
            firstIn={fastest(username, playerStates[username])}
          />
        ))}
    </AnimatePresence>
  );

  return (
    <div className="player-stats-container">
      <h3 className="stats-header">Score Summary</h3>
      {squads ? (
        SQUAD_NAMES.map((team) => (
          <TeamScores
            key={team}
            team={team}
            members={squads[team]}
            playerStates={playerStates}
            settled={averages?.[team]}
            rows={rows}
          />
        ))
      ) : (
        <AnimatePresence mode="sync">
          {Object.entries(playerStates)
            .sort(
              ([, a], [, b]) =>
                // Those still in come first in a match with lives, where being out is not a score.
                Number(a.out === true) - Number(b.out === true) ||
                (b.score ?? 0) - (a.score ?? 0)
            )
            .map(([username, state]) => (
              <PlayerStatRow
                key={username}
                username={username}
                state={state}
                picture={profilePictures?.[username]}
                badge={badgeIn(players?.[username])}
                isSelf={username === loggedInUser}
                showScore={!gameType?.includes("coop")}
                onReport={onReport}
                firstIn={fastest(username, state)}
                maxLives={maxLives}
                progress={progress?.[username]}
              />
            ))}
        </AnimatePresence>
      )}
    </div>
  );
};

export default ScoreSummary;

import React from "react";
import { useSelector } from "react-redux";
import { AnimatePresence } from "framer-motion";
import { RootState } from "../../../redux/store";
import PlayerStatRow from "./PlayerStatRow";
import type { PlayerState } from "../../../types/lobby";

interface ScoreSummaryProps {
  playerStates: { [username: string]: PlayerState };
  gameType: string | undefined;
  profilePictures: { [username: string]: string } | undefined;
  onReport: (username: string) => void;
}

const ScoreSummary: React.FC<ScoreSummaryProps> = ({
  playerStates,
  gameType,
  profilePictures,
  onReport
}) => {
  const loggedInUser = useSelector((state: RootState) => state.user.username);

  return (
    <div className="player-stats-container">
      <h3 className="stats-header">Score Summary</h3>
      <AnimatePresence mode="sync">
        {Object.entries(playerStates)
          .sort(([, a], [, b]) => (b.score ?? 0) - (a.score ?? 0))
          .map(([username, state]) => (
            <PlayerStatRow
              key={username}
              username={username}
              state={state}
              picture={profilePictures?.[username]}
              isSelf={username === loggedInUser}
              showScore={!gameType?.includes("coop")}
              onReport={onReport}
            />
          ))}
      </AnimatePresence>
    </div>
  );
};

export default ScoreSummary;

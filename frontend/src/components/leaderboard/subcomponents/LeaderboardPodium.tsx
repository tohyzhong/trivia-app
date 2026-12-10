import React from "react";
import defaultAvatar from "../../../assets/default-avatar.jpg";
import { Link } from "react-router-dom";

interface RowData {
  username: string;
  profilePicture: string;
  correctAnswer: number;
  totalAnswer: number;
  correctRate?: number;
  wonMatches?: number;
  totalMatches?: number;
  winRate?: number;
  rank: number;
  score: number;
}

// A ratio the table computed; -1 marks a player with nothing to divide by.
const percent = (value?: number) =>
  value === -1 ? "N.A." : `${value?.toFixed(2)}%`;

// What a podium place says, by the statistic the rows are ranked by.
const DETAILS: Record<string, (data: RowData) => string> = {
  correctAnswer: (data) => `${data.correctAnswer} Correct Answers`,
  totalAnswer: (data) => `${data.totalAnswer} Questions Answered`,
  correctRate: (data) => `${percent(data.correctRate)} Correct`,
  wonMatches: (data) => `${data.wonMatches} Matches Won`,
  totalMatches: (data) => `${data.totalMatches} Matches`,
  winRate: (data) => `${percent(data.winRate)} Won`,
  score: (data) => data.score.toLocaleString("en-US")
};

interface LeaderboardPodiumProps {
  podiumData: RowData[];
  sortField: string;
}

const LeaderboardPodium: React.FC<LeaderboardPodiumProps> = ({
  podiumData,
  sortField
}) => {
  // Silver, gold, bronze from left to right; players tied for a place all stand on it.
  const podiumDisplayData = [2, 1, 3].flatMap((rank) =>
    podiumData.filter((data) => data.rank === rank)
  );

  const getUserDetail = (data: RowData) => DETAILS[sortField]?.(data) ?? "";

  return (
    <div className="leaderboard-podium-container">
      {podiumDisplayData.map((data) => (
        <div className={`podium-item podium-${data.rank}`} key={data.username}>
          <div className="podium-user-detail">
            <strong>{getUserDetail(data)}</strong>
          </div>
          <div className="podium-user-detail podium-username">
            <Link to={`/profile/${data.username}`} style={{ all: "unset" }}>
              <strong>{data.username}</strong>
            </Link>
          </div>
          <div className="podium-stand">
            <Link to={`/profile/${data.username}`} style={{ all: "unset" }}>
              <img
                src={data.profilePicture || defaultAvatar}
                alt={data.username}
                onError={(e) => (e.currentTarget.src = defaultAvatar)}
                style={{ backgroundColor: "#0000008c" }}
              />
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
};

export default LeaderboardPodium;

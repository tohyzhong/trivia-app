import React from "react";
import CosmeticAvatar from "../../cosmetics/CosmeticAvatar";
import PlayerLook from "../../cosmetics/PlayerLook";
import { avatarOf } from "../../cosmetics/badge";
import { Link } from "react-router-dom";
import type { RowData } from "./useRankedRows";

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

// The picture's size by place.
const SIZES: Record<number, number> = { 1: 80, 2: 60, 3: 40 };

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
            <Link to={`/profile/${data.username}`} className="plain-link">
              <strong>
                <PlayerLook name={data.username} badge={data} plate={false} />
              </strong>
            </Link>
          </div>
          <div className="podium-stand">
            <Link to={`/profile/${data.username}`} className="plain-link">
              {/* The link is named by the player and by what the picture says it wears. */}
              <span className="podium-name">{data.username}</span>
              <span>
                <CosmeticAvatar
                  {...avatarOf(
                    data.profilePicture,
                    data,
                    SIZES[data.rank] ?? 40
                  )}
                />
              </span>
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
};

export default LeaderboardPodium;

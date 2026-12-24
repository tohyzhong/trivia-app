import React from "react";
import { Link } from "react-router-dom";
import type { Stats, UserProfile } from "./useProfile";

const STAT_ROWS: [string, string][] = [
  ["Overall Score", "score"],
  ["Win Rate", "winRate"],
  ["Matches Won", "wonMatches"],
  ["Total Matches", "totalMatches"],
  ["Correct Rate", "correctRate"],
  ["Correct Answers", "correctAnswer"],
  ["Total Answered", "totalAnswer"]
];

const StatsCard: React.FC<{ title: string; stats: Stats }> = ({
  title,
  stats
}) => (
  <div className="profile-details">
    <h3>{title}</h3>
    {STAT_ROWS.map(([label, key]) => (
      <p key={key}>
        <strong>{label}:</strong> {stats[key]}
      </p>
    ))}
  </div>
);

// The stats of both game types, beside the friends list (the Friends link always stays reachable).
const ProfileSummary: React.FC<{ user: UserProfile }> = ({ user }) => (
  <div className="profile-details-container">
    <div className="stats-container">
      <StatsCard title="Classic Stats:" stats={user.classicStats} />
      <StatsCard title="Knowledge Stats:" stats={user.knowledgeStats} />
    </div>

    <div className="friends-list-container">
      <div className="friends-list">
        <h3>
          <Link to={`/profile/${user.username}/friends`}>Friends:</Link>
        </h3>
        {user.friends.length > 0 ? (
          <ul>
            {user.friends.map((friend, index) => (
              <li key={friend.username}>
                <Link to={`/profile/${friend.username}`}>
                  <span>{index + 1}. </span>
                  {friend.username}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>No friends yet</p>
        )}
      </div>
    </div>
  </div>
);

export default ProfileSummary;

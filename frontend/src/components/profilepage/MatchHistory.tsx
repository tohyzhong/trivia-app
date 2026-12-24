import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import "../../styles/matchhistory.css";
import "../../styles/phone-pages.css";
import { motion } from "framer-motion";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { sameUser } from "./sameUser";
import MatchEntry from "./MatchEntry";
import EmptyState from "../EmptyState";
import { useMatchHistory } from "./useMatchHistory";
import BackLink from "../BackLink";

const MatchHistory: React.FC = () => {
  // User details
  const { username } = useParams<{ username: string }>();
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const own = sameUser(username, loggedInUser);
  const { loading, failed, matchHistory } = useMatchHistory(username);

  const [expandedIndexes, setExpandedIndexes] = useState<Set<number>>(
    new Set()
  );

  const toggleDetails = (index: number) => {
    setExpandedIndexes((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(index)) {
        newSet.delete(index);
      } else {
        newSet.add(index);
      }
      return newSet;
    });
  };

  return loading ? (
    <p role="status">Loading match history...</p>
  ) : (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="match-history-div-full phone-page phone-card">
        <BackLink to={`/profile/${username}`} />
        <div className="match-history-div-header">
          <h1>
            <Link className="user-name" to={`/profile/${username}`}>
              {username}&apos;s
            </Link>{" "}
            Game History (Last 10)
          </h1>
        </div>
        <div className="match-history-container">
          {failed && <p>Could not load the match history.</p>}
          {!failed && matchHistory.length === 0 && (
            <EmptyState
              icon="🏆"
              title={`${own ? "You have" : `${username} has`} not played any matches yet.`}
              {...(own ? { next: { label: "Play now", to: "/play" } } : {})}
            />
          )}
          {matchHistory.map((match, index) => (
            <MatchEntry
              key={`match-${index}`}
              match={match}
              index={index}
              username={username}
              isExpanded={expandedIndexes.has(index)}
              onToggle={toggleDetails}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
};

export default MatchHistory;

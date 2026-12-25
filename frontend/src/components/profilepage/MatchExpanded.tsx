import React from "react";
import { Link } from "react-router-dom";
import type { MatchDetails } from "./useMatchHistory";

const DOT_COLORS: Record<string, string> = { correct: "green", wrong: "red" };

const AnswerDots: React.FC<{
  title: string;
  results: [string, string][];
  keyPrefix: string;
}> = ({ title, results, keyPrefix }) => (
  <div className="answer-history">
    <h4>{title}</h4>
    <div className="dots-container">
      {results.map(([q, result]) => (
        <span
          key={`${keyPrefix}-${q}`}
          className="dot"
          style={{ backgroundColor: DOT_COLORS[result] ?? "gray" }}
          title={`Q${q}: ${result}`}
        ></span>
      ))}
    </div>
  </div>
);

const PlayerScores: React.FC<{ match: MatchDetails; username: string }> = ({
  match,
  username
}) => (
  <div className="player-scores">
    <h4>Player Scores:</h4>
    <ul>
      {Object.entries(match.playerScoreSummary)
        .sort(([, a], [, b]) => b.score - a.score)
        .map(([player, stat]) => (
          <li
            className={
              player === username ? "player-score-user" : "player-score"
            }
            key={player}
          >
            <Link className="player-name phone-link" to={`/profile/${player}`}>
              {player}
            </Link>
            <span className="player-score-value">
              {match.type.includes("coop") ? match.teamScore : stat.score} Score
            </span>
            <span className="player-correct-value">{stat.correct} Correct</span>
          </li>
        ))}
    </ul>
  </div>
);

const MatchExpanded: React.FC<{
  match: MatchDetails;
  index: number;
  username: string;
}> = ({ match, index, username }) => (
  <div className="match-details-expanded">
    {match.difficulty != null && (
      <div className="difficulty">
        <h4>Difficulty: {match.difficulty}</h4>
      </div>
    )}

    {match.type.includes("coop") && (
      <AnswerDots
        title="Team Answer History:"
        keyPrefix={`team-${index}`}
        // Each entry is the team's result followed by the vote detail.
        results={Object.entries(match.teamAnswerHistory).map(([q, result]) => [
          q,
          result[0]
        ])}
      />
    )}

    <AnswerDots
      title="Answer History:"
      keyPrefix={`dot-${index}`}
      results={Object.entries(match.answerHistory)}
    />

    <div className="category-stats">
      <h4>{username}&apos;s Stats:</h4>
      <ul>
        {Object.entries(match.categoryStats).map(([cat, stat]) => (
          <li key={cat}>
            <strong>{cat}</strong>: {stat.correct} Correct / {stat.total}{" "}
            Questions
          </li>
        ))}
      </ul>
    </div>

    <PlayerScores match={match} username={username} />
  </div>
);

export default MatchExpanded;

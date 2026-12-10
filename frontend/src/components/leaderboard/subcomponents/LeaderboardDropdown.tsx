import React from "react";
import { KNOWLEDGE_CATEGORIES } from "../boards";

interface Props {
  gameFormat: string;
  setGameFormat: (val: string) => void;
  mode: string;
  setMode: (val: string) => void;
  category: string;
  setCategory: (val: string) => void;
  categories: string[];
}

const LeaderboardDropdown: React.FC<Props> = ({
  gameFormat,
  setGameFormat,
  mode,
  setMode,
  category,
  setCategory,
  categories
}) => {
  return (
    <div className="leaderboard-dropdown-container">
      <div className="dropdown-group">
        <label className="dropdown-label" htmlFor="leaderboard-format">
          Game Type
        </label>
        <select
          id="leaderboard-format"
          className="leaderboard-dropdown"
          value={gameFormat}
          onChange={(e) => setGameFormat(e.target.value)}
        >
          <option value="classic">Classic</option>
          <option value="knowledge">Knowledge</option>
        </select>
      </div>

      <div className="dropdown-group">
        <label className="dropdown-label" htmlFor="leaderboard-mode">
          Mode
        </label>
        <select
          id="leaderboard-mode"
          className="leaderboard-dropdown"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="Overall">Overall</option>
          <option value="Solo">Solo</option>
          <option value="Versus">Versus</option>
          <option value="Co-Op">Co-Op</option>
        </select>
      </div>

      <div className="dropdown-group">
        <label className="dropdown-label" htmlFor="leaderboard-category">
          Category
        </label>
        <select
          id="leaderboard-category"
          className="leaderboard-dropdown"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {gameFormat === "classic"
            ? categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))
            : KNOWLEDGE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
        </select>
      </div>
    </div>
  );
};

export default LeaderboardDropdown;

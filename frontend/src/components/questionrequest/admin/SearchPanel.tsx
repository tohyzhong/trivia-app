import React from "react";
import ModeButtons from "./ModeButtons";
import type { Question } from "../questionTypes";

interface SearchPanelProps {
  modes: string[];
  mode: string;
  onMode: (mode: string) => void;
  query: string;
  onQuery: (text: string) => void;
  isSearching: boolean;
  results: Question[];
  onOpen: (question: Question) => void;
}

/** The search box over the existing questions, with the list of what was found. */
const SearchPanel: React.FC<SearchPanelProps> = ({
  modes,
  mode,
  onMode,
  query,
  onQuery,
  isSearching,
  results,
  onOpen
}) => (
  <>
    <ModeButtons modes={modes} current={mode} onSelect={onMode} />
    <br />

    <input
      type="text"
      value={query}
      onChange={(e) => onQuery(e.target.value)}
      placeholder="Search by Questions/Options or Search by User Contributor"
      className="search-input"
    />

    <div className="search-results">
      {isSearching && <h1 style={{ color: "black" }}>Searching...</h1>}
      <ul className="search-results-list">
        {results.map((result) => (
          <li
            key={result._id}
            onClick={() => onOpen(result)}
            className="search-result-item"
          >
            {mode === "Classic" ? result.question : result.correctOption}
          </li>
        ))}
      </ul>
    </div>
  </>
);

export default SearchPanel;

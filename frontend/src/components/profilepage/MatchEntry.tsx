import React from "react";
import MatchExpanded from "./MatchExpanded";
import type { MatchDetails } from "./useMatchHistory";

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true
};

const MODE_DISPLAY_NAMES: Record<string, string> = {
  "solo-classic": "Solo Classic",
  "solo-knowledge": "Solo Knowledge",
  "coop-classic": "Co-op Classic",
  "coop-knowledge": "Co-op Knowledge",
  "versus-classic": "Versus Classic",
  "versus-knowledge": "Versus Knowledge"
};

/** A mode with no display name of its own shows as the server sent it. */
const modeDisplayName = (type: string) => MODE_DISPLAY_NAMES[type] ?? type;

const formatDate = (value: Date | string | null | undefined) => {
  // new Date(null) is the 1970 epoch, not an invalid date.
  const date = new Date(value ?? NaN);
  if (Number.isNaN(date.getTime())) return "Unknown date";

  // The parts are named, so a browser that spaces the text differently cannot shift them.
  const part = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", DATE_OPTIONS)
      .formatToParts(date)
      .map(({ type, value }) => [type, value])
  );
  return `${part.weekday}, ${part.day} ${part.month} ${part.year}, ${part.hour}:${part.minute} ${part.dayPeriod.toUpperCase()}`;
};

interface MatchEntryProps {
  match: MatchDetails;
  index: number;
  username: string;
  isExpanded: boolean;
  onToggle: (index: number) => void;
}

/** One match: the summary row, and its details while it is open. */
const MatchEntry: React.FC<MatchEntryProps> = ({
  match,
  index,
  username,
  isExpanded,
  onToggle
}) => (
  <div>
    <div
      className={`match-history-item ${match.color}`}
      role="button"
      tabIndex={0}
      aria-expanded={isExpanded}
      onClick={() => onToggle(index)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onToggle(index);
      }}
    >
      <div className="match-date">
        <h3>Date Finished:</h3>
        <h4>{formatDate(match.date)}</h4>
      </div>
      <h3 className="match-state">{match.state.toUpperCase()}</h3>
      <div className="match-details">
        <div className="match-type">
          <h3>
            Mode: <br />
            {modeDisplayName(match.type)}
          </h3>
        </div>
        <div className="match-stats">
          <h3>Game Stats:</h3>
          <p>
            <strong>Correctly Answered: </strong>
            {match.type.includes("coop")
              ? Object.values(match.teamAnswerHistory).filter(
                  (entry) => entry[0] === "correct"
                ).length
              : match.correctNumber}
            <br />
            <strong>Total Questions: </strong>
            {match.totalPlayed}
          </p>
        </div>
      </div>
      <h4 className="match-detailed-view">
        {isExpanded ? "Collapse ↑" : "See Details →"}
      </h4>
    </div>

    {isExpanded && (
      <MatchExpanded match={match} index={index} username={username} />
    )}
  </div>
);

export default MatchEntry;

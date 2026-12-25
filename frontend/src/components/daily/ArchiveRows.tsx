import React from "react";
import { useNavigate } from "react-router-dom";
import ActionButton from "../ActionButton";
import { useIsPhone } from "../../hooks/useIsPhone";
import { MAX_GUESSES } from "./daily";
import type { ArchiveRow } from "./useDailyArchive";

const RESULTS = {
  won: { kind: "daily-right", text: "✓ Solved" },
  lost: { kind: "daily-wrong", text: "✗ Not solved" },
  playing: { kind: "daily-near", text: "… In progress" }
};

const dayLabel = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });

const resultOf = (status: ArchiveRow["status"], isToday: boolean) => {
  if (status) return RESULTS[status];
  return {
    kind: "daily-none",
    text: isToday ? "- Not played yet" : "- Not played"
  };
};

/** One day of the archive: how the player did, and the way to its puzzle. */
const Row: React.FC<{ row: ArchiveRow; isToday: boolean }> = ({
  row: { date, number, status, guesses },
  isToday
}) => {
  const navigate = useNavigate();
  // A phone's row has no room for the game's name before the number.
  const name = useIsPhone() ? `#${number}` : `Rizz Daily #${number}`;
  const { kind, text } = resultOf(status, isToday);
  const finished = status === "won" || status === "lost";
  const open = isToday ? "success" : "primary";

  return (
    <tr className={isToday ? "today" : undefined}>
      <td className="daily-date">{dayLabel(date)}</td>
      <td className="daily-name">
        <div>
          <span>{name}</span>
          {isToday && <span className="daily-tag">Today</span>}
        </div>
      </td>
      <td className={`daily-result ${kind}`}>{text}</td>
      <td className="daily-used">
        {guesses ? `${guesses} / ${MAX_GUESSES}` : "-"}
      </td>
      <td className="daily-open">
        <ActionButton
          variant={finished ? "plain" : open}
          onClick={() => navigate(isToday ? "/daily" : `/daily/${date}`)}
        >
          {finished ? `View daily #${number}` : `Play daily #${number}`}
        </ActionButton>
      </td>
    </tr>
  );
};

const ArchiveRows: React.FC<{
  today: ArchiveRow | null;
  past: ArchiveRow[];
  tableRef: React.Ref<HTMLTableElement>;
}> = ({ today, past, tableRef }) => (
  <table
    ref={tableRef}
    className="daily-archive-table"
    aria-label="Puzzles"
    // Takes the focus by script, never by Tab.
    tabIndex={-1}
  >
    <thead>
      <tr>
        <th>Date</th>
        <th>Puzzle</th>
        <th>Result</th>
        <th className="daily-used">Guesses</th>
        <th>
          <span className="daily-sr">Open</span>
        </th>
      </tr>
    </thead>
    <tbody>
      {today && <Row row={today} isToday />}
      {past.map((row) => (
        <Row key={row.date} row={row} isToday={false} />
      ))}
    </tbody>
  </table>
);

export default ArchiveRows;

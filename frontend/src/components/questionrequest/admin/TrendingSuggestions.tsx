import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import ActionButton from "../../ActionButton";
import { useBusy } from "../../../hooks/useBusy";
import { useTrends, type Decision, type Trend } from "./useTrends";
import "../../../styles/trending.css";

// Where an admin reads up on a name; each takes it as an encoded search text.
const LOOKUPS = [
  { site: "Know Your Meme", search: "https://knowyourmeme.com/search?q=" },
  { site: "Reddit", search: "https://www.reddit.com/search/?q=" }
];

interface RowProps {
  trend: Trend;
  onDecide: (decision: Decision, trend: Trend) => Promise<void>;
}

/** Write question, Mark used and Dismiss. The decisions are held while one of them runs. */
const RowActions: React.FC<RowProps> = ({ trend, onDecide }) => {
  const navigate = useNavigate();
  const [running, setRunning] = useState<Decision | null>(null);
  const { run } = useBusy();
  const send = (decision: Decision) =>
    run(async () => {
      setRunning(decision);
      try {
        await onDecide(decision, trend);
      } finally {
        setRunning(null);
      }
    });
  const button = (decision: Decision, label: string) => (
    <ActionButton
      variant="plain"
      className="loading-button"
      onClick={() => send(decision)}
      busy={running === decision}
      disabled={running !== null && running !== decision}
    >
      {label}
    </ActionButton>
  );

  return (
    <div className="trend-actions">
      <ActionButton
        variant="success"
        className="trend-write"
        onClick={() =>
          navigate(
            `/question-request/knowledge?answer=${encodeURIComponent(trend.name)}`
          )
        }
        disabled={running !== null}
      >
        Write question
      </ActionButton>
      {button("used", "Mark used")}
      {button("dismiss", "Dismiss")}
    </div>
  );
};

const screenText = (trend: Trend) =>
  trend.screen
    ? `${trend.screen.meme ? "Meme" : "Not a meme"} · ${
        trend.screen.safe ? "Safe" : "Unsafe"
      } · ${Math.round(trend.screen.relevance * 100)}%`
    : "Unscreened";

const TrendRow: React.FC<RowProps> = (props) => {
  const { name, rank, known } = props.trend;
  return (
    <tr role="row">
      <td role="cell" className="trend-rank trend-end">
        {rank}
      </td>
      <td role="cell" className="trend-name">
        {name}
      </td>
      <td role="cell" className="trend-known">
        {known && (
          <>
            <span aria-hidden="true">✓ </span>
            <span>Already in the bank</span>
          </>
        )}
      </td>
      <td role="cell" className="trend-screen">
        {screenText(props.trend)}
      </td>
      <td role="cell" className="trend-lookup">
        <span className="trend-label">Look up</span>
        <div className="trend-links">
          {LOOKUPS.map(({ site, search }) => (
            <a
              key={site}
              href={search + encodeURIComponent(name)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {site}
              <span aria-hidden="true"> ↗</span>
            </a>
          ))}
        </div>
      </td>
      <td role="cell">
        <RowActions {...props} />
      </td>
    </tr>
  );
};

const COLUMNS = [
  { heading: "Rank", className: "trend-col-rank trend-end" },
  { heading: "Meme name" },
  { heading: "In the bank", className: "trend-col-known" },
  { heading: "Screen", className: "trend-col-screen" },
  { heading: "Look up", className: "trend-col-lookup" },
  { heading: "Actions", className: "trend-col-actions trend-end" }
];

// The roles are named because a phone lays the rows out as blocks, which drops a table's own.
const TrendTable: React.FC<{
  trends: Trend[];
  onDecide: RowProps["onDecide"];
}> = ({ trends, onDecide }) => (
  <table className="trend-table" role="table">
    <thead role="rowgroup">
      <tr role="row">
        {COLUMNS.map(({ heading, className }) => (
          <th
            key={heading}
            role="columnheader"
            scope="col"
            className={className}
          >
            {heading}
          </th>
        ))}
      </tr>
    </thead>
    <tbody role="rowgroup">
      {trends.map((trend) => (
        <TrendRow key={trend._id} trend={trend} onDecide={onDecide} />
      ))}
    </tbody>
  </table>
);

const Notice: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children
}) => (
  <div className="trend-empty">
    <p>
      <strong>{title}</strong>
    </p>
    <p className="trend-note">{children}</p>
  </div>
);

/** What Imgflip's ranking holds that nobody has decided yet, for an admin to write questions from. */
const TrendingSuggestions: React.FC = () => {
  const [showKnown, setShowKnown] = useState(false);
  const [showUnsafe, setShowUnsafe] = useState(false);
  const { list, isLoading, loadMore, retry, decide } = useTrends(
    showKnown,
    showUnsafe
  );

  if (!list)
    return (
      <div className="trending">
        {isLoading ? (
          <p>Loading…</p>
        ) : (
          <>
            <p>The trending names could not be loaded.</p>
            <div className="trend-more">
              <ActionButton variant="plain" onClick={retry}>
                Retry
              </ActionButton>
            </div>
          </>
        )}
      </div>
    );
  const { trends, hasMore, enabled } = list;
  // Names stored while the intake was on stay listed after it is switched off.
  if (!enabled && !trends.length)
    return (
      <div className="trending">
        <Notice title="Trend intake is switched off.">
          Imgflip&apos;s ranking is not fetched until the owner turns it on in
          the server settings (TREND_INTAKE=on). Questions can still be
          submitted by hand.
        </Notice>
      </div>
    );

  return (
    <div className="trending">
      <label className="trend-switch">
        <input
          type="checkbox"
          checked={showKnown}
          onChange={(e) => setShowKnown(e.target.checked)}
        />
        Show names that are already answers
      </label>
      <label className="trend-switch">
        <input
          type="checkbox"
          checked={showUnsafe}
          onChange={(e) => setShowUnsafe(e.target.checked)}
        />
        Show unsafe suggestions
      </label>
      {trends.length > 0 && <TrendTable trends={trends} onDecide={decide} />}
      {!trends.length && !hasMore && (
        <Notice title="No new trending names right now.">
          The ranking is fetched once a day.
          {!showKnown &&
            " Names that are already answers are hidden; turn the switch on to see them."}
        </Notice>
      )}
      {hasMore && (
        <div className="trend-more">
          <ActionButton
            variant="plain"
            className="loading-button"
            onClick={loadMore}
            busy={isLoading}
          >
            Load more
          </ActionButton>
        </div>
      )}
    </div>
  );
};

export default TrendingSuggestions;

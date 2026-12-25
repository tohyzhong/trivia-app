import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import ActionButton from "../ActionButton";
import EmptyState from "../EmptyState";
import { useIsGuest } from "../../hooks/useIsGuest";
import ArchiveRows from "./ArchiveRows";
import Unavailable from "./Unavailable";
import { useDailyArchive } from "./useDailyArchive";
import "../../styles/daily.css";

const AccountNeeded: React.FC = () => (
  <EmptyState
    icon="🧩"
    title="Past puzzles need an account"
    hint="Sign up to keep a streak and play past puzzles."
    action="Sign up"
    to="/auth/signup"
  />
);

/** The table, once anything is in it, and the way to older days. */
const Days: React.FC<{ archive: ReturnType<typeof useDailyArchive> }> = ({
  archive: { today, past, failed, busy, older }
}) => {
  const table = useRef<HTMLTableElement>(null);
  const paged = useRef(false);
  const more = older !== null;

  // The button that had the focus leaves with the last page: the list takes it.
  useEffect(() => {
    if (paged.current && !more) table.current?.focus();
  }, [more]);

  return (
    <>
      {(today || past!.length > 0) && (
        <ArchiveRows today={today!} past={past!} tableRef={table} />
      )}
      {past!.length === 0 && <p>No past puzzles yet.</p>}
      {failed && <p role="alert">{failed.message}</p>}
      {older && (
        <ActionButton
          variant="plain"
          busy={busy}
          onClick={() => {
            paged.current = true;
            void older();
          }}
        >
          Show older puzzles
        </ActionButton>
      )}
    </>
  );
};

const AccountArchive: React.FC = () => {
  const archive = useDailyArchive();
  const { today, past, failed, todayFailed } = archive;
  const navigate = useNavigate();

  // Refused: this session is not an account's after all, and asking again would not change that.
  if (failed?.status === 403) return <AccountNeeded />;
  if (!past && failed)
    return <Unavailable error={failed} gone={false} onRetry={archive.retry} />;
  // Both answers first, so today's row does not push the others down.
  if (!past || today === undefined)
    return <p role="status">Loading puzzles…</p>;
  return (
    <section className="daily-archive">
      <div className="daily-archive-head">
        <h1>Daily Meme archive</h1>
        <ActionButton variant="success" onClick={() => navigate("/daily")}>
          Today&apos;s puzzle
        </ActionButton>
      </div>
      <p className="daily-card">
        Past puzzles are for fun and do not change your streak.
      </p>
      {todayFailed && (
        <Unavailable
          error={todayFailed}
          gone={false}
          onRetry={archive.retryToday}
        />
      )}
      <Days archive={archive} />
    </section>
  );
};

/** Past puzzles are for accounts: a guest is offered one, and the server is not asked. */
const DailyArchive: React.FC = () => {
  const guest = useIsGuest();

  return (
    <div className="daily archive">
      {guest ? <AccountNeeded /> : <AccountArchive />}
    </div>
  );
};

export default DailyArchive;

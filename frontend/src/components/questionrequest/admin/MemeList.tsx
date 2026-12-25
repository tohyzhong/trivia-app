import React, { useEffect, useRef } from "react";
import {
  LuChevronFirst,
  LuChevronLast,
  LuChevronLeft,
  LuChevronRight
} from "react-icons/lu";
import ActionButton from "../../ActionButton";
import {
  BLANK,
  draftOf,
  PAGE_SIZE,
  type Draft,
  type MemePage,
  type useMemeList
} from "./useMemes";

/** The same turns, order and wording as the paging of the admin screens' grids. */
const Pager: React.FC<{
  list: MemePage;
  disabled: boolean;
  onTurn: (page: number) => void;
}> = ({ list: { page, pages, total }, disabled, onTurn }) => {
  const turn = (label: string, to: number, Icon: React.ElementType) => (
    <button
      type="button"
      aria-label={label}
      disabled={disabled || to === page || to < 1 || to > pages}
      onClick={() => onTurn(to)}
    >
      <Icon aria-hidden="true" />
    </button>
  );
  return (
    <div className="meme-pager">
      <span>
        {(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, total)} of{" "}
        {total}
      </span>
      <div className="meme-pager-turns">
        {turn("First page", 1, LuChevronFirst)}
        {turn("Previous page", page - 1, LuChevronLeft)}
        <span>
          Page {page} of {pages}
        </span>
        {turn("Next page", page + 1, LuChevronRight)}
        {turn("Last page", pages, LuChevronLast)}
      </div>
    </div>
  );
};

const MemeRows: React.FC<{
  memes: MemePage["memes"];
  openId?: string;
  disabled: boolean;
  onOpen: (draft: Draft) => void;
}> = ({ memes, openId, disabled, onOpen }) => (
  <ul className="meme-list">
    {memes.map((meme) => (
      <li key={meme._id}>
        <button
          type="button"
          data-meme={meme._id}
          aria-current={meme._id === openId || undefined}
          disabled={disabled}
          onClick={() => onOpen(draftOf(meme))}
        >
          <strong>{meme.name}</strong>
          <span className="meme-muted">
            {meme.aliases.length}{" "}
            {meme.aliases.length === 1 ? "alias" : "aliases"}
          </span>
        </button>
      </li>
    ))}
  </ul>
);

/** The search box, the memes found and the way to a new one. */
const MemeList: React.FC<{
  memes: ReturnType<typeof useMemeList>;
  openId?: string;
  /** A meme is being saved or deleted. */
  busy: boolean;
  returnTo: { id?: string } | null;
  onOpen: (draft: Draft) => void;
}> = ({ memes, openId, busy, returnTo, onOpen }) => {
  const root = useRef<HTMLDivElement>(null);
  const { text, list, error, loading, search, turnTo, reload } = memes;

  // The form that had the focus is gone: back to its row, else to the search field.
  useEffect(() => {
    if (!returnTo) return;
    const row = root.current.querySelector<HTMLButtonElement>(
      `[data-meme="${returnTo.id}"]`
    );
    (row && !row.disabled ? row : root.current.querySelector("input")).focus();
  }, [returnTo]);

  return (
    <div className="meme-side" ref={root}>
      <input
        type="text"
        aria-label="Search memes"
        placeholder="Search memes"
        maxLength={60}
        value={text}
        onChange={(e) => search(e.target.value)}
      />
      {error && (
        <div role="alert" className="meme-field">
          <span>{error}</span>
          <ActionButton variant="success" onClick={reload}>
            Retry
          </ActionButton>
        </div>
      )}
      {loading && <p role="status">Loading...</p>}
      {!loading && list && !list.memes.length && <p>No memes found.</p>}
      {list && (
        <MemeRows
          memes={list.memes}
          openId={openId}
          disabled={busy || loading}
          onOpen={onOpen}
        />
      )}
      {list?.pages > 1 && (
        <Pager list={list} disabled={loading} onTurn={turnTo} />
      )}
      <ActionButton
        variant="success"
        disabled={busy}
        onClick={() => onOpen(BLANK)}
      >
        New meme
      </ActionButton>
    </div>
  );
};

export default MemeList;

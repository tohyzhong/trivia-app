import React from "react";
import ActionButton from "../../ActionButton";
import {
  blankPrompt,
  draftOf,
  type Draft,
  type usePromptList
} from "./usePrompts";

/** The search box, one page of the prompts found and the way to a new one. */
const PromptList: React.FC<{
  list: ReturnType<typeof usePromptList>;
  openId?: string;
  busy: boolean;
  onOpen: (draft: Draft) => void;
}> = ({ list, openId, busy, onOpen }) => {
  const { data, error, loading, text, search, turnTo } = list;
  return (
    <div className="prompt-side">
      <input
        type="text"
        aria-label="Search prompts"
        placeholder="Search prompts"
        maxLength={140}
        value={text}
        onChange={(e) => search(e.target.value)}
      />
      {error && (
        <div role="alert" className="prompt-field">
          <span>{error}</span>
          <ActionButton variant="success" onClick={list.reload}>
            Retry
          </ActionButton>
        </div>
      )}
      {loading && <p role="status">Loading...</p>}
      {!loading && data && !data.prompts.length && <p>No prompts found.</p>}
      <ul className="prompt-list">
        {data?.prompts.map((prompt) => (
          <li key={prompt._id}>
            <button
              type="button"
              aria-current={prompt._id === openId || undefined}
              disabled={busy}
              onClick={() => onOpen(draftOf(prompt))}
            >
              <strong>{prompt.question}</strong>
              <span className="prompt-muted">{prompt.answerCount} answers</span>
            </button>
          </li>
        ))}
      </ul>
      {data && data.pages > 1 && (
        <div className="prompt-pager">
          <ActionButton
            variant="plain"
            disabled={data.page <= 1}
            onClick={() => turnTo(data.page - 1)}
          >
            Previous
          </ActionButton>
          <span>
            Page {data.page} of {data.pages}
          </span>
          <ActionButton
            variant="plain"
            disabled={data.page >= data.pages}
            onClick={() => turnTo(data.page + 1)}
          >
            Next
          </ActionButton>
        </div>
      )}
      <ActionButton
        variant="success"
        disabled={busy}
        onClick={() => onOpen(blankPrompt())}
      >
        New prompt
      </ActionButton>
    </div>
  );
};

export default PromptList;

import React, { useState } from "react";
import { api, failureOf } from "../../../utils/api";
import type { CrowdTier } from "../../../types/lobby";
import ActionButton from "../../ActionButton";
import TierSelect from "./TierSelect";
import {
  PATH,
  useToast,
  type Answer,
  type Suggestion,
  type useLoaded
} from "./usePrompts";

const FAILED = "Failed to resolve the suggestion.";

type Resolution =
  | { action: "add"; norm: string; name: string; tier: CrowdTier }
  | { action: "dismiss"; norm: string };

// A player wrote the text: it is only ever shown as text or as the value of a field.
const SuggestionRow: React.FC<{
  row: Suggestion;
  busy: boolean;
  onResolve: (resolution: Resolution) => void;
}> = ({ row: { norm, sample, count }, busy, onResolve }) => {
  const [name, setName] = useState(sample);
  const [tier, setTier] = useState<CrowdTier | "">("");

  return (
    <li className="prompt-suggestion" aria-label={sample}>
      <strong className="prompt-phone-only">{sample}</strong>
      <input
        type="text"
        aria-label="Name"
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <span className="prompt-players">
        <span>{count}</span>
        <span className="prompt-phone-only">
          {count === 1 ? " player" : " players"}
        </span>
      </span>
      <TierSelect label="Tier" value={tier} onChange={setTier} />
      <ActionButton
        variant="success"
        busy={busy}
        disabled={!tier || !name.trim()}
        onClick={() =>
          tier && onResolve({ action: "add", norm, name, tier: tier })
        }
      >
        Add
      </ActionButton>
      <ActionButton
        variant="plain"
        busy={busy}
        onClick={() => onResolve({ action: "dismiss", norm })}
      >
        Dismiss
      </ActionButton>
    </li>
  );
};

/** The answers players typed that are not on the list, for staff to add or dismiss. */
const PromptSuggestions: React.FC<{
  promptId: string;
  intro: string;
  queue: ReturnType<typeof useLoaded<{ suggestions: Suggestion[] }>>;
  /** The one busy guard of the whole screen: no resolve runs beside an editor write. */
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  onAdded: (promptId: string, answer: Answer, version?: number) => void;
}> = ({ promptId, intro, queue, busy, run, onAdded }) => {
  const toast = useToast();
  const rows = queue.data?.suggestions;

  // Whatever the answer, the queue is read again: the row may be gone already.
  const resolve = (resolution: Resolution) =>
    run(async () => {
      try {
        const reply = await api<{
          message: string;
          answer?: Answer;
          version?: number;
        }>(`${PATH}/${promptId}/suggestions/resolve`, {
          method: "POST",
          body: resolution,
          fallback: FAILED
        });
        if (reply.answer) onAdded(promptId, reply.answer, reply.version);
        toast(reply.message, true);
      } catch (error) {
        toast(failureOf(error, FAILED));
      } finally {
        queue.reload();
      }
    });

  return (
    <div className="prompt-queue">
      <p className="prompt-muted">{intro}</p>
      {queue.error && (
        <div role="alert" className="prompt-field">
          <span>{queue.error}</span>
          <ActionButton variant="success" onClick={queue.reload}>
            Retry
          </ActionButton>
        </div>
      )}
      {queue.loading && <p role="status">Loading...</p>}
      {rows && !rows.length && <p>No suggestions.</p>}
      {!!rows?.length && (
        <>
          <div className="prompt-suggestion prompt-columns" aria-hidden="true">
            <span>Typed answer</span>
            <span className="prompt-players">Players</span>
            <span>Tier</span>
          </div>
          <ul aria-label="Suggestions">
            {rows.map((row) => (
              <SuggestionRow
                key={row.norm}
                row={row}
                busy={busy}
                onResolve={resolve}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default PromptSuggestions;

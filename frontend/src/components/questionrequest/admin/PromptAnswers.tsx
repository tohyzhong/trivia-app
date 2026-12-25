import React from "react";
import ActionButton from "../../ActionButton";
import { CROWD_TIER_NAMES } from "../../game/gamelobby/gameRules";
import TierSelect from "./TierSelect";
import type { DraftAnswer } from "./usePrompts";

const AnswerRow: React.FC<{
  answer: DraftAnswer;
  n: number;
  onChange: (change: Partial<DraftAnswer>) => void;
  onRemove: () => void;
  busy: boolean;
  canRemove: boolean;
}> = ({ answer, n, onChange, onRemove, busy, canRemove }) => (
  <li className="prompt-answer">
    <label className="prompt-field prompt-name">
      <span className="prompt-phone-only">Answer</span>
      <input
        type="text"
        aria-label={`Name of answer ${n}`}
        maxLength={60}
        value={answer.name}
        onChange={(e) => onChange({ name: e.target.value })}
      />
    </label>
    <label className="prompt-field prompt-aliases">
      <span className="prompt-phone-only">Aliases (up to 5)</span>
      <input
        type="text"
        aria-label={`Aliases of answer ${n}`}
        placeholder="Separate with commas"
        value={answer.aliases}
        onChange={(e) => onChange({ aliases: e.target.value })}
      />
    </label>
    <div className="prompt-tier">
      <span className="prompt-phone-only">Tier</span>
      <TierSelect
        label={`Tier of answer ${n}`}
        value={answer.tier}
        onChange={(tier) => onChange({ tier })}
      />
    </div>
    <ActionButton
      variant="danger"
      className="prompt-remove"
      busy={busy}
      disabled={!canRemove}
      onClick={onRemove}
    >
      Remove<span className="prompt-hidden"> answer {n}</span>
    </ActionButton>
  </li>
);

/** The answers of the prompt. A phone has one open at a time; the others are a row each. */
const PromptAnswers: React.FC<{
  answers: DraftAnswer[];
  phone: boolean;
  openAt: number;
  busy: boolean;
  onOpen: (at: number) => void;
  onRemove: (removed: DraftAnswer) => void;
  onChange: (answers: DraftAnswer[]) => void;
}> = ({ answers, phone, openAt, busy, onOpen, onRemove, onChange }) => (
  <>
    <div className="prompt-label-row">
      <strong>Answers</strong>
      <span className="prompt-muted">{answers.length} / 40</span>
    </div>
    <div className="prompt-answer prompt-columns" aria-hidden="true">
      <span>Name</span>
      <span>Aliases (up to 5)</span>
      <span>Tier</span>
    </div>
    <ul className="prompt-answers" aria-label="Answers">
      {answers.map((answer, i) =>
        phone && i !== openAt ? (
          <li key={answer.key}>
            <button
              type="button"
              className="prompt-collapsed"
              onClick={() => onOpen(i)}
            >
              <span>{answer.name || "New answer"}</span>
              <span>{CROWD_TIER_NAMES[answer.tier]} ▸</span>
            </button>
          </li>
        ) : (
          <AnswerRow
            key={answer.key}
            answer={answer}
            n={i + 1}
            busy={busy}
            canRemove={answers.length > 3}
            onChange={(change) =>
              onChange(
                answers.map((a) => (a === answer ? { ...a, ...change } : a))
              )
            }
            onRemove={() => onRemove(answer)}
          />
        )
      )}
    </ul>
  </>
);

export default PromptAnswers;

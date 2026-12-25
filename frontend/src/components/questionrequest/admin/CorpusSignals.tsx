import React, { useState } from "react";
import ActionButton from "../../ActionButton";
import QuestionPicture from "../../picture/QuestionPicture";
import { useBusy } from "../../../hooks/useBusy";
import type { Question } from "../questionTypes";
import { evidenceLines } from "./signalEvidence";
import {
  rowId,
  useCorpusSignals,
  type Format,
  type Signal,
  type SignalType,
  type Verb
} from "./useCorpusSignals";

interface SectionText {
  type: SignalType;
  title: string;
  /** The heading of the evidence column. */
  column: string;
  empty: string;
  /** When something would appear here. */
  hint: string;
  note?: string;
}

const SECTIONS: SectionText[] = [
  {
    type: "difficulty",
    title: "Suggested difficulty",
    column: "Difficulty",
    empty: "No difficulty suggestions right now.",
    hint: "A question appears here after 30 answers, when its label is far from where its correct rate ranks it.",
    note: "Suggestions compare questions with each other: labels that are all wrong the same way are not caught, and each Apply moves the others."
  },
  {
    type: "alias",
    title: "Suggested accepted spelling",
    column: "Typed answers",
    empty: "No spelling suggestions right now.",
    hint: "A spelling appears here once it has been typed 3 times as a near miss of the answer."
  },
  {
    type: "answer-key",
    title: "Possible wrong answer key",
    column: "Picks",
    empty: "No wrong answer keys suspected right now.",
    hint: "A question appears here after 30 answers, when a wrong answer clearly beats the stored one."
  },
  {
    type: "unplayed",
    title: "Unplayed questions",
    column: "Last shown",
    empty: "No unplayed questions right now.",
    hint: "A question appears here when no match has shown it for 180 days."
  }
];

const FORMATS: { format: Format; label: string }[] = [
  { format: "classic", label: "Classic" },
  { format: "knowledge", label: "Knowledge" }
];

const APPLICABLE: SignalType[] = ["difficulty", "alias"];

/** The question a signal is about: its text, or its picture and answer. */
const Subject: React.FC<{ question: Question }> = ({ question }) =>
  question.type === "knowledge" ? (
    <div className="corpus-question">
      <QuestionPicture
        stored={question.question}
        alt="Picture of the question"
      />
      <div>
        <strong>{question.correctOption}</strong>
        <span>Knowledge</span>
      </div>
    </div>
  ) : (
    <>{question.question}</>
  );

interface RowActionsProps {
  signal: Signal;
  onAct: (verb: Verb, signal: Signal) => Promise<void>;
  onEdit: (question: Question) => void;
}

/** Apply or Edit question, and Dismiss. Both are held while one of their calls runs. */
const RowActions: React.FC<RowActionsProps> = ({ signal, onAct, onEdit }) => {
  const [running, setRunning] = useState<Verb | null>(null);
  const { run } = useBusy();
  const send = (verb: Verb) =>
    run(async () => {
      setRunning(verb);
      try {
        await onAct(verb, signal);
      } finally {
        setRunning(null);
      }
    });

  return (
    <div className="corpus-actions">
      {APPLICABLE.includes(signal.type) ? (
        <ActionButton
          variant="success"
          className="loading-button"
          onClick={() => send("apply")}
          busy={running === "apply"}
          disabled={signal.evidence.knownName || running === "dismiss"}
        >
          Apply
        </ActionButton>
      ) : (
        <ActionButton
          variant="primary"
          className="wide"
          onClick={() => onEdit(signal.question)}
          disabled={running !== null}
        >
          Edit question
        </ActionButton>
      )}
      <ActionButton
        variant="plain"
        className="loading-button"
        onClick={() => send("dismiss")}
        busy={running === "dismiss"}
        disabled={running === "apply"}
      >
        Dismiss
      </ActionButton>
    </div>
  );
};

const SignalRow: React.FC<RowActionsProps> = (props) => {
  const { question, evidence } = props.signal;
  return (
    <tr>
      <td>
        <Subject question={question} />
      </td>
      <td className="corpus-number" data-label="Answered">
        {evidence.answered}
      </td>
      <td className="corpus-number" data-label="Correct">
        {evidence.correctRate === null
          ? "N/A"
          : `${Math.round(evidence.correctRate * 100)}%`}
      </td>
      <td className="corpus-evidence">
        {evidenceLines(props.signal).map(({ label, before, value, after }) => (
          <span className="corpus-line" data-label={label} key={label}>
            {before && <span className="corpus-aside">{before}</span>}
            {value}
            {after && <span className="corpus-aside">{after}</span>}
          </span>
        ))}
      </td>
      <td className="corpus-number" data-label="Reports">
        {evidence.reports}
      </td>
      <td>
        <RowActions {...props} />
      </td>
    </tr>
  );
};

interface SignalTableProps {
  column: string;
  signals: Signal[];
  onAct: RowActionsProps["onAct"];
  onEdit: RowActionsProps["onEdit"];
}

const SignalTable: React.FC<SignalTableProps> = ({
  column,
  signals,
  onAct,
  onEdit
}) => (
  <table className="corpus-table">
    <thead>
      <tr>
        <th scope="col">Question</th>
        <th scope="col" className="corpus-number">
          Answered
        </th>
        <th scope="col" className="corpus-number">
          Correct
        </th>
        <th scope="col">{column}</th>
        <th scope="col" className="corpus-number">
          Reports
        </th>
        <th scope="col" className="corpus-number">
          Actions
        </th>
      </tr>
    </thead>
    <tbody>
      {signals.map((signal) => (
        <SignalRow
          key={rowId(signal)}
          signal={signal}
          onAct={onAct}
          onEdit={onEdit}
        />
      ))}
    </tbody>
  </table>
);

type SectionRowsProps = Pick<
  SignalTableProps,
  "column" | "onAct" | "onEdit"
> & {
  text: SectionText;
  signals: Signal[] | undefined;
  hasMore: boolean;
  isLoading: boolean;
};

/** A section's table, or why it has none: still loading, not loaded, or nothing to list. */
const SectionRows: React.FC<SectionRowsProps> = ({
  text,
  signals,
  hasMore,
  isLoading,
  ...table
}) => {
  if (!signals)
    return (
      <p>{isLoading ? "Loading…" : "These suggestions could not be loaded."}</p>
    );
  if (signals.length) return <SignalTable signals={signals} {...table} />;
  return hasMore ? null : (
    <div className="corpus-empty">
      <p>
        <strong>{text.empty}</strong>
      </p>
      <p className="corpus-note">{text.hint}</p>
    </div>
  );
};

interface SignalSectionProps {
  text: SectionText;
  format: Format;
  onEdit: RowActionsProps["onEdit"];
  /** How many Applies the tab has seen. */
  applied: number;
  onApplied: (signal: Signal) => void;
}

/** One kind of suggestion: its table, what is missing when it has no row, and Load more. */
const SignalSection: React.FC<SignalSectionProps> = ({
  text,
  format,
  onEdit,
  applied,
  onApplied
}) => {
  const { signals, hasMore, isLoading, loadMore, act } = useCorpusSignals(
    text.type,
    format,
    applied,
    onApplied
  );
  const heading = `signals-${text.type}`;
  // Typed answers are what a Knowledge question has where a Classic one has picks.
  const column =
    text.type === "answer-key" && format === "knowledge"
      ? "Typed answers"
      : text.column;

  return (
    <section className="corpus-section" aria-labelledby={heading}>
      <div className="corpus-heading">
        <h3 id={heading}>{text.title}</h3>
        {text.note && <p className="corpus-note">{text.note}</p>}
      </div>
      <SectionRows
        text={text}
        column={column}
        signals={signals}
        hasMore={hasMore}
        isLoading={isLoading}
        onAct={act}
        onEdit={onEdit}
      />
      {hasMore && (
        <div className="corpus-more">
          <ActionButton
            variant="plain"
            className="loading-button wide"
            onClick={loadMore}
            busy={isLoading}
          >
            Load more
          </ActionButton>
        </div>
      )}
    </section>
  );
};

/** What play says an admin should look at, one format at a time. Nothing changes without a click. */
const CorpusSignals: React.FC<{
  onEdit: (question: Question) => void;
  /** An Apply went through, for whoever else holds a copy of its question. */
  onApplied: (signal: Signal) => void;
}> = ({ onEdit, onApplied }) => {
  const [format, setFormat] = useState<Format>("classic");
  const [applied, setApplied] = useState(0);
  const settle = (signal: Signal) => {
    setApplied((count) => count + 1);
    onApplied(signal);
  };
  const sections = SECTIONS.filter(
    ({ type }) => type !== "alias" || format === "knowledge"
  );

  return (
    <div className="corpus-signals">
      <div className="corpus-format" role="group" aria-label="Question type">
        {FORMATS.map((option) => (
          <button
            key={option.format}
            type="button"
            aria-pressed={option.format === format}
            onClick={() => setFormat(option.format)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {sections.map((text) => (
        <SignalSection
          // A new format is a new list: what is still on its way for the old one is dropped.
          key={`${format} ${text.type}`}
          text={text}
          format={format}
          onEdit={onEdit}
          applied={applied}
          onApplied={settle}
        />
      ))}
    </div>
  );
};

export default CorpusSignals;

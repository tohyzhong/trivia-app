import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";
import { useBusy } from "../../../hooks/useBusy";
import { useReportError } from "../../../hooks/useReportError";
import { useIsGuest } from "../../../hooks/useIsGuest";
import { api } from "../../../utils/api";
import "../../../styles/ActionButton.css";
import "./ReportQuestion.css";

// The id of the round's question, for the button the reveal places below its answers.
const QuestionId = createContext<string | undefined>(undefined);

/** Names the question that a report below it is about. */
export const ReportedQuestion: React.FC<{
  // Every question is sent with its id; the lobby types leave it out.
  question: object | null;
  children: React.ReactNode;
}> = ({ question, children }) => (
  <QuestionId.Provider value={(question as { _id?: string } | null)?._id}>
    {children}
  </QuestionId.Provider>
);

// What the player reads, and the word the server stores.
const REASONS = [
  ["The answer is wrong", "Wrong answer"],
  ["The question is unclear", "Unclear"],
  ["The picture is broken", "Picture broken"],
  ["It is not suitable", "Not suitable"]
];

/** The fixed reasons, and the way out without sending one. */
const Reasons: React.FC<{
  onPick: (reason: string) => void;
  onCancel: () => void;
}> = ({ onPick, onCancel }) => (
  <>
    <div className="report-question-backdrop" onClick={onCancel} />
    <div
      className="report-question-menu"
      role="group"
      aria-label="Report this question"
      // Tab past either end closes the list, so focus cannot move on behind it.
      onKeyDown={(event) => {
        const choices = event.currentTarget.querySelectorAll("button");
        const end = choices[event.shiftKey ? 0 : choices.length - 1];
        if (event.key === "Tab" && event.target === end) {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <strong>Report this question</strong>
      {REASONS.map(([label, reason], index) => (
        <button
          key={reason}
          type="button"
          className="action-button plain"
          autoFocus={index === 0}
          onClick={() => onPick(reason)}
        >
          {label}
        </button>
      ))}
      <button type="button" className="action-button plain" onClick={onCancel}>
        Cancel
      </button>
    </div>
  </>
);

const ReportMenu: React.FC<{ questionId: string }> = ({ questionId }) => {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const { busy, run } = useBusy();
  const reportError = useReportError();
  const trigger = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLParagraphElement>(null);

  // The button that had the focus is gone: the words that replace it take it.
  useEffect(() => {
    if (sent && document.activeElement === document.body) done.current.focus();
  }, [sent]);

  const close = () => {
    setOpen(false);
    trigger.current.focus();
  };

  const send = (reason: string) => {
    close();
    run(async () => {
      try {
        await api("/api/question-reports", {
          method: "POST",
          body: { questionId, reason },
          fallback: "Could not send the report. Try again."
        });
        setSent(true);
      } catch (error) {
        reportError(error);
      }
    });
  };

  if (sent)
    return (
      <div className="report-question">
        <p ref={done} tabIndex={-1} className="report-question-done">
          ✓ Question reported
        </p>
      </div>
    );

  return (
    <div
      className="report-question"
      onKeyDown={(event) => open && event.key === "Escape" && close()}
    >
      <button
        ref={trigger}
        type="button"
        className={`action-button plain ${busy ? "disabled" : ""}`}
        aria-label="Report this question"
        aria-expanded={open}
        aria-busy={busy}
        // Not `disabled`, which would drop the keyboard focus.
        aria-disabled={busy || undefined}
        onClick={() => busy || setOpen((was) => !was)}
      >
        ⚑ Report this question
      </button>
      {open && <Reasons onPick={send} onCancel={close} />}
    </div>
  );
};

/** "Report this question" with its fixed reasons; a report is sent once. */
const ReportQuestion: React.FC = () => {
  const questionId = useContext(QuestionId);
  // Reports are for accounts: the server refuses a guest's.
  const guest = useIsGuest();
  return questionId && !guest ? (
    <ReportMenu key={questionId} questionId={questionId} />
  ) : null;
};

export default ReportQuestion;

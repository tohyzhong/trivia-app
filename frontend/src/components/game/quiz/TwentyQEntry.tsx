import React, { useId, useState } from "react";
import { useBusy } from "../../../hooks/useBusy";
import { useReportError } from "../../../hooks/useReportError";
import { playClickSound } from "../../../utils/soundManager";
import { TWENTYQ_MAX_LENGTH } from "../gamelobby/gameRules";

/** One box and its button; the text stays until the server has taken it. */
const TwentyQEntry: React.FC<{
  label: string;
  button: string;
  variant: "ask" | "guess";
  disabled: boolean;
  onSend: (text: string) => Promise<void>;
}> = ({ label, button, variant, disabled, onSend }) => {
  const id = useId();
  const countId = useId();
  const [value, setValue] = useState("");
  const { busy, run } = useBusy();
  const reportError = useReportError();
  const text = value.trim();
  const send = (form: HTMLFormElement) => {
    const sent = value;
    playClickSound();
    run(async () => {
      try {
        await onSend(text);
        // What was typed meanwhile is the next question.
        setValue((now) => (now === sent ? "" : now));
        if (form.contains(document.activeElement))
          form.querySelector("input")!.focus();
      } catch (error) {
        reportError(error);
      }
    });
  };

  return (
    <form
      className="twentyq-entry"
      onSubmit={(event) => {
        event.preventDefault();
        if (text && !disabled) send(event.currentTarget);
      }}
    >
      <div className="twentyq-entry-label">
        <label htmlFor={id}>{label}</label>
        <span id={countId} aria-live="polite">
          {`${value.length} / ${TWENTYQ_MAX_LENGTH}`}
        </span>
      </div>
      <input
        id={id}
        type="text"
        autoComplete="off"
        maxLength={TWENTYQ_MAX_LENGTH}
        aria-describedby={countId}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        disabled={disabled}
      />
      {/* Busy keeps the button focusable; a second press does nothing. */}
      <button
        className={`twentyq-${variant}`}
        disabled={disabled}
        aria-disabled={busy || undefined}
      >
        {button}
      </button>
    </form>
  );
};

export default TwentyQEntry;

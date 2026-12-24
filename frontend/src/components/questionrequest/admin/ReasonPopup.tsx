import React, { useId, useState } from "react";
import { useDialogClose } from "../../../hooks/useDialogClose";

interface ReasonPopupProps {
  /** What the moderator is asked for, e.g. "Reason for Rejection". */
  title: string;
  /** The name of the action on the confirm button: it says what will happen. */
  confirmLabel: string;
  confirmTestId: string;
  /** Another action is running on this question: confirming does nothing and the popup stays open. */
  busy: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

/** Asks the moderator for an optional reason before a rejection or a deletion. */
const ReasonPopup: React.FC<ReasonPopupProps> = ({
  title,
  confirmLabel,
  confirmTestId,
  busy,
  onConfirm,
  onCancel
}) => {
  const [reason, setReason] = useState("");
  const titleId = useId();
  const dialogRef = useDialogClose<HTMLDivElement>(onCancel);

  return (
    <div
      className="manual-category-popup-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className="manual-category-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h3 id={titleId}>{title}</h3>
        <textarea
          className="reason-popup-text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Optional: Add a brief explanation"
        />
        <div className="popup-actions">
          <button
            onClick={() => {
              if (!busy) onConfirm(reason);
            }}
            aria-disabled={busy || undefined}
            className={busy ? "reject-button disabled" : "reject-button"}
            data-testid={confirmTestId}
          >
            {confirmLabel}
          </button>
          <button onClick={onCancel} className="approve-button">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReasonPopup;

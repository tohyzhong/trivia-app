import React, { useId } from "react";
import { useDialogClose } from "../../../hooks/useDialogClose";

interface ManualCategoryPopupProps {
  value: string;
  onChange: (text: string) => void;
  /** Another action is running on this question: Approve does nothing and the popup stays open. */
  busy: boolean;
  onApprove: () => void;
  onCancel: () => void;
}

/** Asks for a category that is not in the list, before a question is approved into it. */
const ManualCategoryPopup: React.FC<ManualCategoryPopupProps> = ({
  value,
  onChange,
  busy,
  onApprove,
  onCancel
}) => {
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
        <h3 id={titleId}>Enter Manual Category</h3>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type category name..."
        />
        <div className="popup-actions">
          <button
            onClick={() => {
              if (!busy) onApprove();
            }}
            className="approve-button"
            data-testid="approve-button"
          >
            Approve
          </button>
          <button onClick={onCancel} className="reject-button">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default ManualCategoryPopup;

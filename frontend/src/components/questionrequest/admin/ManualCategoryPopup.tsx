import React from "react";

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
}) => (
  <div className="manual-category-popup-overlay">
    <div className="manual-category-popup">
      <h3>Enter Manual Category</h3>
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

export default ManualCategoryPopup;

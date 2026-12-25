import React from "react";

/** A lobby section's state on a phone, where one section folds the other. */
export interface Fold {
  open: boolean;
  onToggle: () => void;
}

const FoldToggle: React.FC<Fold & { label: string }> = ({
  label,
  open,
  onToggle
}) => (
  <button
    className="fold-toggle"
    aria-label={label}
    aria-expanded={open}
    onClick={onToggle}
  >
    {open ? "▴" : "▾"}
  </button>
);

export default FoldToggle;

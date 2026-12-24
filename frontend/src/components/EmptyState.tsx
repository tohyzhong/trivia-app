import React from "react";
import { Link } from "react-router-dom";
import { playClickSound } from "../utils/soundManager";
import "../styles/ActionButton.css";
import "../styles/first-visit.css";

interface EmptyStateProps {
  icon: string;
  title: string;
  hint?: string;
  /** The label of the next step. Omit with `to` for an empty state with no next step. */
  action?: string;
  /** Where the next step leads. */
  to?: string;
}

/** A list with nothing in it: says what is missing and offers the next step. */
const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  hint,
  action,
  to
}) => (
  <div className="empty-state">
    <span className="empty-state-icon" aria-hidden="true">
      {icon}
    </span>
    <h2>{title}</h2>
    {hint && <p>{hint}</p>}
    {action && to && (
      <Link className="action-button primary" to={to} onClick={playClickSound}>
        {action}
      </Link>
    )}
  </div>
);

export default EmptyState;

import React from "react";
import { Link } from "react-router-dom";
import { playClickSound } from "../utils/soundManager";
import "../styles/ActionButton.css";
import "../styles/first-visit.css";

interface EmptyStateProps {
  icon: string;
  title: string;
  hint?: string;
  /** The next step, as one label and destination; omit for an empty state with no next step. */
  next?: { label: string; to: string };
}

/** A list with nothing in it: says what is missing and offers the next step. */
const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, hint, next }) => (
  <div className="empty-state">
    <span className="empty-state-icon" aria-hidden="true">
      {icon}
    </span>
    <h2>{title}</h2>
    {hint && <p>{hint}</p>}
    {next && (
      <Link
        className="action-button primary"
        to={next.to}
        onClick={playClickSound}
      >
        {next.label}
      </Link>
    )}
  </div>
);

export default EmptyState;

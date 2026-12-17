import React from "react";
import { useNavigate } from "react-router-dom";
import ActionButton from "./ActionButton";
import { playClickSound } from "../utils/soundManager";
import "../styles/first-visit.css";

interface EmptyStateProps {
  icon: string;
  title: string;
  hint?: string;
  /** The label of the next step. */
  action: string;
  /** Where the next step leads. */
  to: string;
}

/** A list with nothing in it: says what is missing and offers the next step. */
const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  hint,
  action,
  to
}) => {
  const navigate = useNavigate();
  return (
    <div className="empty-state">
      <span className="empty-state-icon" aria-hidden="true">
        {icon}
      </span>
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
      <ActionButton
        variant="primary"
        onClick={() => {
          playClickSound();
          navigate(to);
        }}
      >
        {action}
      </ActionButton>
    </div>
  );
};

export default EmptyState;

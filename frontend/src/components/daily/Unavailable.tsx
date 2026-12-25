import React from "react";
import ActionButton from "../ActionButton";
import EmptyState from "../EmptyState";
import { useIsGuest } from "../../hooks/useIsGuest";
import type { ApiError } from "../../utils/api";

interface UnavailableProps {
  error: ApiError;
  /** The server has no puzzle here for this player, so asking again would not help. */
  gone: boolean;
  onRetry: () => void;
}

/** Why there is no puzzle to show, and what to do next. */
const Unavailable: React.FC<UnavailableProps> = ({ error, gone, onRetry }) => {
  const signUp = useIsGuest() && error.status === 403;

  if (!gone)
    return (
      <div className="daily-card">
        <p role="alert">{error.message}</p>
        <ActionButton variant="primary" onClick={onRetry}>
          Try again
        </ActionButton>
      </div>
    );
  return (
    <EmptyState
      icon="🧩"
      title={error.message}
      action={signUp ? "Sign up" : "Play a game"}
      to={signUp ? "/auth/signup" : "/play"}
    />
  );
};

export default Unavailable;

import React from "react";
import { Link, useNavigate } from "react-router-dom";
import ActionButton from "../ActionButton";

/** The way to past puzzles for an account, and for a guest the offer of one. */
const AccountPrompt: React.FC<{ account: boolean }> = ({ account }) => {
  const navigate = useNavigate();

  if (account)
    return (
      <ActionButton variant="plain" onClick={() => navigate("/daily/archive")}>
        Past puzzles
      </ActionButton>
    );
  return (
    <div className="daily-card">
      <p>Sign up to keep a streak and play past puzzles.</p>
      <Link className="action-button primary" to="/auth/signup">
        Sign up
      </Link>
    </div>
  );
};

export default AccountPrompt;

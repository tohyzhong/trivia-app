import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useIsGuest } from "../../hooks/useIsGuest";
import { isLobbyPage } from "../../hooks/useAccountRedirects";
import "../../styles/ActionButton.css";

/** One row for a guest: plain text, and the shared secondary sign-up button. */
const GuestBanner: React.FC = () => {
  const isGuest = useIsGuest();
  const { pathname } = useLocation();
  // A lobby and its match are laid out to the whole screen, and leaving for sign-up would drop them.
  if (!isGuest || isLobbyPage(pathname)) return null;

  return (
    <div className="guest-banner">
      <span>Playing as guest — scores are not saved.</span>
      <Link
        className="action-button plain guest-banner-signup"
        to="/auth/signup"
      >
        Sign up
      </Link>
    </div>
  );
};

export default GuestBanner;

import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useIsGuest } from "../../hooks/useIsGuest";
import { isLobbyPage } from "../../hooks/useAccountRedirects";

/** Tells a guest what they are missing. */
const GuestBanner: React.FC = () => {
  const isGuest = useIsGuest();
  const { pathname } = useLocation();
  // A lobby and its match are laid out to the whole screen, and leaving for sign-up would drop them.
  if (!isGuest || isLobbyPage(pathname)) return null;

  return (
    <Link className="guest-banner" to="/auth/signup">
      Playing as guest - sign up to keep your scores
    </Link>
  );
};

export default GuestBanner;

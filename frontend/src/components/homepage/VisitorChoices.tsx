import React from "react";
import { Link } from "react-router-dom";
import ActionButton from "../ActionButton";
import { usePlayAsGuest } from "../../hooks/usePlayAsGuest";
import { useIsGuest } from "../../hooks/useIsGuest";

/** The two ways in for someone without an account on screen: as a guest, or with one. */
const VisitorChoices: React.FC = () => {
  const guest = usePlayAsGuest();
  const isGuest = useIsGuest();

  // A guest is already in a session: no Play as guest again, only the way to an account.
  if (isGuest) {
    return (
      <section className="progress">
        <h2>Calling All Rizzlers!</h2>
        <div className="guest-choices">
          <Link to="/auth/login" className="guest-choice account-choice">
            Log In
          </Link>
          <Link to="/auth/signup" className="guest-choice account-choice">
            Sign Up
          </Link>
        </div>
        <p>You are playing as a guest — sign up to keep your scores.</p>
      </section>
    );
  }

  return (
    <section className="progress">
      <h2>Calling All Rizzlers!</h2>
      <div className="guest-choices">
        <ActionButton
          className="guest-choice guest-play"
          busy={guest.busy}
          onClick={guest.playAsGuest}
        >
          Play as Guest
        </ActionButton>
        <Link to="/auth/login" className="guest-choice account-choice">
          Log In / Sign Up
        </Link>
      </div>
      <p>Guests can play solo modes. Co-op and versus need an account.</p>
    </section>
  );
};

export default VisitorChoices;

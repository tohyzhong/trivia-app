import React from "react";
import { Link } from "react-router-dom";
import ActionButton from "../ActionButton";
import { usePlayAsGuest } from "../../hooks/usePlayAsGuest";

/** The two ways in for someone without an account on screen: as a guest, or with one. */
const VisitorChoices: React.FC = () => {
  const guest = usePlayAsGuest();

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
      <p>
        Guests can play solo modes and the Daily Meme. Co-op and versus need an
        account.
      </p>
    </section>
  );
};

export default VisitorChoices;

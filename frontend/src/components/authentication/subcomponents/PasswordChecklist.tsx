import React from "react";
import { IoCheckmark, IoClose } from "react-icons/io5";
import { isPasswordTooLong, PASSWORD_TOO_LONG } from "./passwordLimits";
import "../../../styles/passwordchecklist.css";

// The length rule the server also enforces; the byte cap is shown in plain words, never as its limit.
const MIN_LENGTH = 12;

interface PasswordChecklistProps {
  password: string;
}

/** The one password rule a player can act on, ticked once the typed password meets it. */
const PasswordChecklist: React.FC<PasswordChecklistProps> = ({ password }) => {
  const met = [...password].length >= MIN_LENGTH;

  return (
    <>
      <ul className="password-checklist" aria-label="Password rules">
        <li className={met ? "met" : "unmet"}>
          {met ? (
            <IoCheckmark aria-hidden="true" />
          ) : (
            <IoClose aria-hidden="true" />
          )}{" "}
          At least {MIN_LENGTH} characters
          <span className="password-checklist-state">
            {met ? "met" : "not met"}
          </span>
        </li>
      </ul>
      {isPasswordTooLong(password) && (
        <p className="password-too-long" role="alert">
          {PASSWORD_TOO_LONG}
        </p>
      )}
    </>
  );
};

export default PasswordChecklist;

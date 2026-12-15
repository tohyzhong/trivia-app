import React from "react";
import "../../../styles/passwordchecklist.css";

// The same limits as the server's password policy (backend/utils/passwordPolicy.js).
const MIN_LENGTH = 12;
const MAX_BYTES = 72;

interface PasswordChecklistProps {
  password: string;
}

/** The password rules, each ticked once the typed password meets it. */
const PasswordChecklist: React.FC<PasswordChecklistProps> = ({ password }) => {
  const rules = [
    {
      label: `At least ${MIN_LENGTH} characters`,
      met: [...password].length >= MIN_LENGTH
    },
    {
      label: `At most ${MAX_BYTES} bytes (accented letters and emoji take more than one)`,
      met: new TextEncoder().encode(password).length <= MAX_BYTES
    }
  ];

  return (
    <ul className="password-checklist" aria-label="Password rules">
      {rules.map(({ label, met }) => (
        <li key={label} className={met ? "met" : "unmet"}>
          {met ? "✓" : "✗"} {label}
        </li>
      ))}
    </ul>
  );
};

export default PasswordChecklist;

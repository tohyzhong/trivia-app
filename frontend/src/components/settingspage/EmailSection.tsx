import React, { useState } from "react";
import ActionButton from "../ActionButton";
import { SectionProps, useAccountRequest } from "./useAccountRequest";

const EmailSection: React.FC<SectionProps> = ({
  username,
  currentPassword,
  onSent
}) => {
  const [newEmail, setNewEmail] = useState("");
  const { busy, remaining, request } = useAccountRequest({
    path: "change-email",
    cooldownKey: "lastEmailChange",
    username,
    currentPassword,
    success:
      "Email change request sent! Please check your new email to verify the change.",
    fallback: "Error changing email",
    onSent
  });

  return (
    <form
      className="email-change"
      onSubmit={(e) => {
        e.preventDefault();
        request({ newEmail: newEmail.trim() });
      }}
    >
      <label htmlFor="new-email">New Email:</label>
      <input
        id="new-email"
        type="email"
        autoComplete="email"
        value={newEmail}
        onChange={(e) => setNewEmail(e.target.value)}
        placeholder="Enter new email"
      />
      <ActionButton
        type="submit"
        busy={busy}
        disabled={remaining > 0 || !currentPassword}
      >
        {remaining > 0
          ? `Wait ${Math.ceil(remaining / 1000)}s to Change Email Again`
          : "Request Email Change"}
      </ActionButton>
    </form>
  );
};

export default EmailSection;

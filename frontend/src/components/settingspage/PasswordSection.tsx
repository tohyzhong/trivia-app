import React from "react";
import ActionButton from "../ActionButton";
import { SectionProps, useAccountRequest } from "./useAccountRequest";

const PasswordSection: React.FC<SectionProps> = ({
  username,
  currentPassword,
  onSent
}) => {
  const { busy, remaining, request } = useAccountRequest({
    path: "change-password",
    cooldownKey: "lastPasswordReset",
    username,
    currentPassword,
    success:
      "Password reset request sent! Please check your email for further instructions.",
    fallback: "Error sending password reset request",
    onSent
  });

  return (
    <div className="password-reset phone-form">
      <ActionButton
        onClick={() => request()}
        busy={busy}
        disabled={remaining > 0 || !currentPassword}
      >
        {remaining > 0
          ? `Wait ${Math.ceil(remaining / 1000)}s to Change Password Again`
          : "Request Password Reset"}
      </ActionButton>
    </div>
  );
};

export default PasswordSection;

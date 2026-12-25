import React from "react";
import ActionButton from "../ActionButton";
import { SectionProps, useAccountRequest } from "./useAccountRequest";

const DangerSection: React.FC<SectionProps> = ({
  username,
  currentPassword,
  onSent
}) => {
  const { busy, remaining, request } = useAccountRequest({
    path: "delete-account",
    cooldownKey: "lastAccountDeletion",
    username,
    currentPassword,
    success: "Please check your email to confirm account deletion.",
    fallback: "Error deleting account",
    onSent
  });

  return (
    <div className="delete-account phone-form">
      <ActionButton
        onClick={() => request()}
        busy={busy}
        disabled={remaining > 0 || !currentPassword}
      >
        {remaining > 0
          ? `Wait ${Math.ceil(remaining / 1000)}s to Request Deletions Again`
          : "Delete Account"}
      </ActionButton>
    </div>
  );
};

export default DangerSection;

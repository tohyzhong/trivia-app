import React, { useState } from "react";
import { api } from "../../utils/api";
import { useLogoutRequest } from "./useLogoutRequest";

interface ChangePasswordFormProps {
  action: string;
  token: string;
  report: (text: string | string[], isError: boolean) => void;
}

const ChangePasswordForm: React.FC<ChangePasswordFormProps> = ({
  action,
  token,
  report
}) => {
  const endSession = useLogoutRequest();
  const [submitting, setSubmitting] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      report("Passwords do not match", true);
      return;
    }

    setSubmitting(true);
    try {
      await api("/api/settings/verify-action", {
        method: "POST",
        body: { token, action, newPassword },
        fallback: "Password change failed"
      });
      alert("Password changed successfully. Redirecting to login page...");
      report("Password changed successfully", false);
      if (await endSession()) window.location.href = "/auth/login";
      return;
    } catch (err) {
      // A refusal lists every broken password rule, one per line.
      report((err as Error).message.split("\n"), true);
    }
    setSubmitting(false);
  };

  return (
    <form className="password-change-form" onSubmit={handleChangePassword}>
      <h3>Change Your Password</h3>
      <label htmlFor="new-password">New Password</label>
      <input
        id="new-password"
        type="password"
        autoComplete="new-password"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        placeholder="Enter new password"
      />
      <label htmlFor="confirm-new-password">Confirm New Password</label>
      <input
        id="confirm-new-password"
        type="password"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        placeholder="Confirm new password"
      />
      <button type="submit" disabled={submitting}>
        Submit New Password
      </button>
    </form>
  );
};

export default ChangePasswordForm;

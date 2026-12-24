import React, { useState } from "react";
import ActionButton from "../../ActionButton";
import { useNavigate } from "react-router-dom";
import PasswordChecklist from "./PasswordChecklist";
import { isPasswordTooLong } from "./passwordLimits";
import ReturnButton from "./ReturnButton";
import ErrorList from "./ErrorList";
import { api, ApiError } from "../../../utils/api";

/** The form behind a verified reset link. */
const NewPasswordForm: React.FC<{ email: string; token: string | null }> = ({
  email,
  token
}) => {
  const navigate = useNavigate();
  const [errorMessages, setErrorMessages] = useState<string[]>([]);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();

    if (newPassword !== confirmPassword) {
      setErrorMessages(["Passwords do not match"]);
      return;
    }

    // The checklist already says this in plain words; the server's byte wording never reaches a player.
    if (isPasswordTooLong(newPassword)) {
      setErrorMessages([]);
      return;
    }

    try {
      await api("/api/auth/resetpassword", {
        method: "POST",
        body: { token, password: newPassword },
        fallback: "Password reset failed"
      });
      alert("Password reset successfully. Redirecting to Login Page...");
      navigate("/auth/login");
    } catch (error) {
      setErrorMessages(
        error instanceof ApiError && error.status !== 0
          ? error.message.split("\n")
          : ["Password reset failed"]
      );
    }
  };

  return (
    <form onSubmit={handlePasswordReset}>
      <h3>Password Reset ({email})</h3>
      <p className="verify-request-successful">
        Request verified successfully!
      </p>
      <input
        type="password"
        placeholder="New Password"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        required
      />
      <PasswordChecklist password={newPassword} />
      <input
        type="password"
        placeholder="Confirm New Password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        required
      />
      <ErrorList messages={errorMessages} />
      <div className="buttons-container">
        <ReturnButton />
        <ActionButton type="submit" variant="success">
          Reset Password
        </ActionButton>
      </div>
    </form>
  );
};

export default NewPasswordForm;

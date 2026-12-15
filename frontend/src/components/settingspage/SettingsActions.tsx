import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import "../../styles/SettingsActions.css";
import { logout } from "../../redux/userSlice";
import { useDispatch } from "react-redux";
import { motion } from "framer-motion";
import { useLinkToken } from "../../hooks/useLinkToken";
import { messageOf } from "../../utils/messageOf";

// What each link that needs a click does, shown beside the button.
const CONFIRM_PROMPTS: Record<string, string> = {
  verify: "Confirm that you want to verify your email address.",
  "change-email": "Confirm that you want to change your email address.",
  "delete-account": "Confirm that you want to permanently delete your account."
};
const CONFIRMABLE_ACTIONS = Object.keys(CONFIRM_PROMPTS);
const ACTIONS = [...CONFIRMABLE_ACTIONS, "change-password"];
// The server answers these when the link itself is refused; trying again cannot help.
const REFUSED_LINK = [400, 404];

const post = (path: string, body: Record<string, string>) =>
  fetch(`${import.meta.env.VITE_API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body)
  });

// A failure page (a gateway error, say) may not be JSON.
const readBody = (response: Response) => response.json().catch(() => ({}));

const Feedback: React.FC<{ message: string | string[]; failed: boolean }> = ({
  message,
  failed
}) => (
  <p className={failed ? "error" : "settings-success"}>
    {Array.isArray(message)
      ? message.map((msg, index) => (
          <p className={failed ? "error" : "success"} key={index}>
            {msg}
          </p>
        ))
      : message}
  </p>
);

const SettingsActions: React.FC = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const [message, setMessage] = useState<string | string[]>([]);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const token = useLinkToken();
  const action = new URLSearchParams(location.search).get("action") || "";
  const usable = Boolean(token) && ACTIONS.includes(action);

  const report = (text: string | string[], isError: boolean) => {
    setMessage(text);
    setFailed(isError);
  };

  // Ends the session in this browser, then leaves the page.
  const signOutTo = async (path: string) => {
    try {
      const res = await fetch(
        `${import.meta.env.VITE_API_URL}/api/auth/logout`,
        { method: "POST", credentials: "include" }
      );

      if (res.ok) {
        dispatch(logout());
        window.location.href = path;
      } else {
        const data = await res.json();
        console.error("Logout failed:", data.message || "An error occurred");
      }
    } catch (err) {
      console.error("Error logging out:", err);
    }
  };

  const handleConfirm = async () => {
    setSent(true);
    try {
      const response =
        action === "verify"
          ? await post("/api/auth/verify", { token })
          : await post("/api/settings/verify-action", { token, action });

      const result = await readBody(response);
      report(messageOf(result, "Error verifying action"), !response.ok);

      if (!response.ok && !REFUSED_LINK.includes(response.status))
        setSent(false);
      if (action === "delete-account" && response.ok) await signOutTo("/");
      // The server ended every session of the account with the new address: this browser's too.
      if (action === "change-email" && response.ok) dispatch(logout());
    } catch (err) {
      report(err.message || "Error verifying action", true);
      setSent(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      report("Passwords do not match", true);
      return;
    }

    setSubmitting(true);
    try {
      const response = await post("/api/settings/verify-action", {
        token,
        action,
        newPassword
      });

      const data = await readBody(response);
      if (response.ok) {
        alert("Password changed successfully. Redirecting to login page...");
        report("Password changed successfully", false);
        await signOutTo("/auth/login");
        return;
      }
      if (data.errors) {
        report(
          data.errors.map((error: { msg: string }) => error.msg),
          true
        );
      } else {
        report(data.error || "Password change failed", true);
      }
    } catch (err) {
      report(err.message || "Error changing password", true);
    }
    setSubmitting(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="settings-actions-container">
        <h1>Action Verification</h1>
        <Feedback message={message} failed={failed} />

        {!usable && (
          <p className="error">
            This link is out of date or invalid. Request a new one.
          </p>
        )}

        {usable && CONFIRMABLE_ACTIONS.includes(action) && !sent && (
          <>
            <p>{CONFIRM_PROMPTS[action]}</p>
            <button onClick={handleConfirm}>Confirm</button>
          </>
        )}

        {usable && action === "change-password" && (
          <div className="password-change-form">
            <h3>Change Your Password</h3>
            <label>New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
            />
            <label>Confirm New Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
            />
            <button onClick={handleChangePassword} disabled={submitting}>
              Submit New Password
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default SettingsActions;

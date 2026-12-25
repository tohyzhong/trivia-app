import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import "../../styles/SettingsActions.css";
import "../../styles/phone-pages.css";
import { motion } from "framer-motion";
import { useLinkToken } from "../../hooks/useLinkToken";
import ActionFeedback from "./ActionFeedback";
import ChangePasswordForm from "./ChangePasswordForm";
import ConfirmLinkAction from "./ConfirmLinkAction";

// What each link that needs a click does, shown beside the button.
const CONFIRM_PROMPTS: Record<string, string> = {
  verify: "Confirm that you want to verify your email address.",
  "change-email": "Confirm that you want to change your email address.",
  "delete-account": "Confirm that you want to permanently delete your account."
};
const CONFIRMABLE_ACTIONS = Object.keys(CONFIRM_PROMPTS);
const ACTIONS = [...CONFIRMABLE_ACTIONS, "change-password"];

const SettingsActions: React.FC = () => {
  const location = useLocation();
  const [message, setMessage] = useState<string | string[]>([]);
  const [failed, setFailed] = useState(false);

  const token = useLinkToken();
  const action = new URLSearchParams(location.search).get("action") || "";
  const usable = Boolean(token) && ACTIONS.includes(action);

  const report = (text: string | string[], isError: boolean) => {
    setMessage(text);
    setFailed(isError);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="settings-actions-container phone-page phone-card">
        <h1>Action Verification</h1>
        <ActionFeedback message={message} failed={failed} />

        {!usable && (
          <p className="error">
            This link is out of date or invalid. Request a new one.
          </p>
        )}

        {usable && CONFIRMABLE_ACTIONS.includes(action) && (
          <ConfirmLinkAction
            action={action}
            token={token}
            prompt={CONFIRM_PROMPTS[action]}
            report={report}
          />
        )}

        {usable && action === "change-password" && (
          <ChangePasswordForm action={action} token={token} report={report} />
        )}
      </div>
    </motion.div>
  );
};

export default SettingsActions;

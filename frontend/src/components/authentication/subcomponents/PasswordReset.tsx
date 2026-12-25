import React from "react";
import "../../../styles/forgotpassword.css";
import "../../../styles/auth-buttons.css";
import { useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { useLinkToken } from "../../../hooks/useLinkToken";
import { useResetLink } from "./useResetLink";
import NewPasswordForm from "./NewPasswordForm";
import ResetRequestForm from "./ResetRequestForm";

const PasswordReset: React.FC = () => {
  const token = useLinkToken();
  const location = useLocation();
  // An old link carried the token in the query string; the request form below is the normal page.
  const linkOutOfDate = !token && location.search.includes("token=");
  const verifiedEmail = useResetLink(token);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="password-reset-page">
        <div className="form-container">
          {verifiedEmail !== null ? (
            <NewPasswordForm email={verifiedEmail} token={token} />
          ) : (
            <ResetRequestForm linkOutOfDate={linkOutOfDate} />
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default PasswordReset;

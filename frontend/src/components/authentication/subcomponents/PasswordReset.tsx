import React, { useEffect } from "react";
import "../../../styles/forgotpassword.css";
import "../../../styles/auth-buttons.css";
import { useLocation, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { motion } from "framer-motion";
import { useLinkToken } from "../../../hooks/useLinkToken";
import { useResetLink } from "./useResetLink";
import NewPasswordForm from "./NewPasswordForm";
import ResetRequestForm from "./ResetRequestForm";

const PasswordReset: React.FC = () => {
  const token = useLinkToken();
  const location = useLocation();
  const navigate = useNavigate();
  const isLoggedIn = useSelector(
    (state: RootState) => state.user.isAuthenticated
  );

  useEffect(() => {
    // A signed-in account has no use for the request form. A mailed reset link
    // (token) stays open: it is opened from mail, signed in or not.
    if (isLoggedIn && !token) navigate("/", { replace: true });
  }, [isLoggedIn, token, navigate]);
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

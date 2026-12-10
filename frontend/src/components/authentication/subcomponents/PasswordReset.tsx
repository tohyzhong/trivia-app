import React, { useEffect } from "react";
import "../../../styles/forgotpassword.css";
import PasswordChecklist from "./PasswordChecklist";
import ReturnButton from "./ReturnButton";
import { useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import { motion } from "framer-motion";
import { useLinkToken } from "../../../hooks/useLinkToken";
import { api, ApiError } from "../../../utils/api";

const PasswordReset: React.FC = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [email, setEmail] = React.useState("");
  const [messageEmail, setMessageEmail] = React.useState("");

  // Check if password request email has been sent
  const [emailSent, setEmailSent] = React.useState(false);
  const [countdown, setCountdown] = React.useState(30);

  // Post-verification
  const [errorMessages, setErrorMessages] = React.useState<string[]>([]);
  const [verified, setVerified] = React.useState(false);
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const token = useLinkToken();
  const location = useLocation();
  // An old link carried the token in the query string; the request form below is the normal page.
  const linkOutOfDate = !token && location.search.includes("token=");

  // Verification of unique token
  const verifyToken = async (token) => {
    if (token) {
      try {
        const data = await api<{ email: string }>("/api/auth/verifyreset", {
          method: "POST",
          body: { token }
        });
        setVerified(true);
        setEmail(data.email);
      } catch (error) {
        // Status 0: no answer came, so the link was never judged.
        const unchecked = error instanceof ApiError && error.status === 0;
        dispatch(
          setError({
            errorMessage: unchecked
              ? "Could not check your reset link. Check your connection and try again."
              : "Invalid or expired token",
            success: false
          })
        );
      }
    }
  };

  useEffect(() => {
    verifyToken(token);
  }, [token]);

  // Email sending handler
  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      await api("/api/auth/forgotpassword", {
        method: "POST",
        body: { email: messageEmail },
        fallback: "Failed to send OTP"
      });
      setEmailSent(true);
      setCountdown(60);
    } catch (error) {
      dispatch(
        setError({
          errorMessage:
            error instanceof ApiError ? error.message : "Failed to send OTP",
          success: false
        })
      );
    }
  };

  // Handle countdown for resending email
  useEffect(() => {
    if (countdown > 0) {
      const timer = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [countdown]);

  // Disable button if countdown is active
  useEffect(() => {
    if (emailSent) {
      const button = document.querySelector(".send-email-button");
      button.textContent = "Resend Email";
      if (countdown <= 0) {
        button.classList.remove("disabled-button");
      } else {
        button.classList.add("disabled-button");
        button.textContent = `Resend Email (${countdown})`;
      }
    }
  }, [countdown, emailSent]);

  // Password reset handler
  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();

    if (newPassword !== confirmPassword) {
      setErrorMessages(["Passwords do not match"]);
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

  return verified ? (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="password-reset-page">
        <div className="form-container">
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
            {errorMessages.length > 0 && (
              <div className="error-message">
                {errorMessages.map((error, index) => (
                  <p key={index}>{error}</p>
                ))}
              </div>
            )}
            <div className="buttons-container">
              <ReturnButton />
              <button type="submit" className="submit-button">
                Reset Password
              </button>
            </div>
          </form>
        </div>
      </div>
    </motion.div>
  ) : (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="password-reset-page">
        <div className="form-container">
          <form onSubmit={handleSendEmail}>
            {linkOutOfDate && (
              <p className="error-message">
                This link is out of date or invalid. Request a new one.
              </p>
            )}
            <input
              type="text"
              value={messageEmail}
              onChange={(e) => setMessageEmail(e.target.value)}
              placeholder="Email"
              required
            />
            {emailSent && (
              <div className="email-sent-container">
                <p className="email-sent-message">
                  An email containing the password reset request has been sent
                  to {messageEmail}
                </p>
                {countdown > 0 && (
                  <p className="email-resend-message">
                    Didn&apos;t receive it?{" "}
                    <a className="email-resend-button">Send again </a>in{" "}
                    {countdown} seconds
                  </p>
                )}
              </div>
            )}
            <div className="buttons-container">
              <ReturnButton />
              <button type="submit" className="submit-button send-email-button">
                Send Email
              </button>
            </div>
          </form>
        </div>
      </div>
    </motion.div>
  );
};

export default PasswordReset;

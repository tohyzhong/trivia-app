import React, { useEffect, useState } from "react";
import ActionButton from "../../ActionButton";
import { useDispatch } from "react-redux";
import ReturnButton from "./ReturnButton";
import { setError } from "../../../redux/errorSlice";
import { api, failureOf } from "../../../utils/api";

/** Counts down to the next send, and says so on the send button once an email went out. */
const useResendCountdown = (emailSent: boolean) => {
  const [countdown, setCountdown] = useState(30);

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

  return [countdown, setCountdown] as const;
};

/** Asks for the mailed reset link, and again after a countdown. */
const ResetRequestForm: React.FC<{ linkOutOfDate: boolean }> = ({
  linkOutOfDate
}) => {
  const dispatch = useDispatch();
  const [messageEmail, setMessageEmail] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [countdown, setCountdown] = useResendCountdown(emailSent);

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
          errorMessage: failureOf(error, "Failed to send OTP"),
          success: false
        })
      );
    }
  };

  return (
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
            An email containing the password reset request has been sent to{" "}
            {messageEmail}
          </p>
          {countdown > 0 && (
            <p className="email-resend-message">
              Didn&apos;t receive it? Send again in {countdown} seconds
            </p>
          )}
        </div>
      )}
      <div className="buttons-container">
        <ReturnButton />
        <ActionButton
          type="submit"
          variant="success"
          className="send-email-button"
        >
          Send Email
        </ActionButton>
      </div>
    </form>
  );
};

export default ResetRequestForm;

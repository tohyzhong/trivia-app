import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate, useSearchParams } from "react-router-dom";
import { setError } from "../../../redux/errorSlice";
import { hasProfanity } from "../../../utils/textSafety";
import { api } from "../../../utils/api";
import { isPasswordTooLong } from "./passwordLimits";
import { useBusy } from "../../../hooks/useBusy";
import { withReturnPath } from "../../../utils/returnPath";

interface Signup {
  email: string;
  username: string;
  password: string;
  passwordConfirmation: string;
}

/** Registers the account the form describes and sends the visitor on to sign in. */
export const useSignup = ({
  email,
  username,
  password,
  passwordConfirmation
}: Signup) => {
  const { busy, run } = useBusy();
  const [errorMessages, setErrorMessages] = useState<string[]>([]);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // A visitor who came from an invite link keeps it through sign-up and sign-in.
  const loginUrl = withReturnPath("/auth/login", searchParams.get("next"));
  const dispatch = useDispatch();

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();

    if (hasProfanity(username)) {
      setErrorMessages(["Username contains profanities."]);
      return;
    }

    if (password !== passwordConfirmation) {
      setErrorMessages(["Passwords do not match"]);
      return;
    }

    // The checklist already says this in plain words; the server's byte wording never reaches a player.
    if (isPasswordTooLong(password)) {
      setErrorMessages([]);
      return;
    }

    return run(async () => {
      setErrorMessages([]);
      try {
        await api("/api/auth/register", {
          method: "POST",
          body: { email, username, password },
          fallback: "Registration failed"
        });
      } catch (error) {
        // The server lists every rule that failed, one per line.
        return setErrorMessages((error as Error).message.split("\n"));
      }
      dispatch(
        setError({
          errorMessage: "Registered successfully. You can sign in now.",
          success: true
        })
      );
      navigate(loginUrl);
    });
  };

  return { busy, errorMessages, handleRegister, loginUrl };
};

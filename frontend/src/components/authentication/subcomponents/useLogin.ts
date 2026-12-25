import React, { useState } from "react";
import { useDispatch } from "react-redux";
import { setUser } from "../../../redux/userSlice";
import { clearError } from "../../../redux/errorSlice";
import { clearLobby } from "../../../redux/lobbySlice";
import { api } from "../../../utils/api";
import { useBusy } from "../../../hooks/useBusy";
import type { Socket } from "socket.io-client";
import type { SignedInAccount } from "./MfaStep";

type LoginReply = SignedInAccount & {
  mfa?: "code" | "enrol";
  mailSent?: boolean;
};

/** The sign-in form's fields, request and the step it leads to. */
export const useLogin = (socket: Socket | null) => {
  const dispatch = useDispatch();
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [loginError, setLoginError] = useState<string>("");
  // A staff password leads on to a code step, or to a mailed link when no authenticator is set up yet.
  const [codeStep, setCodeStep] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>("");
  const { busy, run } = useBusy();

  const signedIn = (data: SignedInAccount) => {
    // The page loaded without a session, so the server refused the live connection and the
    // client does not try again by itself: open a new one that carries the session.
    socket?.disconnect().connect();
    // The "sign in to continue" notice has done its job.
    dispatch(clearError());
    // A lobby joined as a guest is not the account's.
    dispatch(clearLobby());
    dispatch(
      setUser({
        username: username,
        email: data.email,
        verified: data.verified,
        chatBan: data.chatBan,
        gameBan: data.gameBan,
        role: data.role
      })
    );
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    return run(async () => {
      setLoginError("");
      setNotice("");
      let data: LoginReply;
      try {
        data = await api<LoginReply>("/api/auth/login", {
          method: "POST",
          body: { username, password },
          fallback: "Login failed"
        });
      } catch (error) {
        return setLoginError((error as Error).message);
      }
      if (data.mfa === "code") return setCodeStep(true);
      if (data.mfa === "enrol")
        return setNotice(
          data.mailSent
            ? "Staff accounts sign in with an authenticator app. We emailed you a link to set one up; it works for 30 minutes."
            : "Staff accounts sign in with an authenticator app, but the setup email could not be sent. Try again in a few minutes."
        );
      signedIn(data);
    });
  };

  const leaveCodeStep = (reason?: string) => {
    setCodeStep(false);
    setLoginError(reason ?? "");
  };

  return {
    username,
    setUsername,
    password,
    setPassword,
    loginError,
    notice,
    busy,
    codeStep,
    leaveCodeStep,
    signedIn,
    handleLogin
  };
};

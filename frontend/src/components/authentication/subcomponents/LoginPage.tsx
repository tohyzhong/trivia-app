import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { setUser } from "../../../redux/userSlice";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import "../../../styles/loginpage.css";
import MfaStep, { SignedInAccount } from "./MfaStep";
import ReturnButton from "./ReturnButton";
import { RootState } from "../../../redux/store";
import { setError } from "../../../redux/errorSlice";
import { motion } from "framer-motion";
import { messageOf } from "../../../utils/messageOf";

const LoginPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const errorPopupParam = searchParams.get("error") || "";
  const ErrorPopupMessages = {
    login_required: "You must be logged in to view this page."
  };

  useEffect(() => {
    dispatch(
      setError({
        errorMessage: ErrorPopupMessages[errorPopupParam],
        success: false
      })
    );
  }, [errorPopupParam]);

  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [loginError, setLoginError] = useState<string>("");
  // A staff password leads on to a code step, or to a mailed link when no authenticator is set up yet.
  const [codeStep, setCodeStep] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>("");
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const isLoggedIn = useSelector(
    (state: RootState) => state.user.isAuthenticated
  );

  useEffect(() => {
    if (isLoggedIn) {
      window.location.href = "/";
    }
  }, [isLoggedIn, navigate]);

  const signedIn = (data: SignedInAccount) => {
    // window.location.reload();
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
    // navigate('/');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setNotice("");

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();

    if (!res.ok) return setLoginError(messageOf(data, "Login failed"));
    if (data.mfa === "code") return setCodeStep(true);
    if (data.mfa === "enrol")
      return setNotice(
        data.mailSent
          ? "Staff accounts sign in with an authenticator app. We emailed you a link to set one up; it works for 30 minutes."
          : "Staff accounts sign in with an authenticator app, but the setup email could not be sent. Try again in a few minutes."
      );
    signedIn(data);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="login-page">
        <div className="form-container">
          {codeStep ? (
            <MfaStep
              onSignedIn={signedIn}
              onCancel={(reason) => {
                setCodeStep(false);
                setLoginError(reason ?? "");
              }}
            />
          ) : (
            <form onSubmit={handleLogin}>
              {loginError && <div className="error">{loginError}</div>}
              {notice && <div className="notice">{notice}</div>}
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username"
                required
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                required
              />
              <Link className="forgot-password" to="/auth/forgotpassword">
                Forgot Password?
              </Link>
              <div className="buttons-container">
                <ReturnButton />
                <button type="submit" className="submit-button">
                  Login
                </button>
              </div>
              <p className="register-message">
                Don&apos;t have an account?{" "}
                <Link to="/auth/signup">Sign up here!</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default LoginPage;

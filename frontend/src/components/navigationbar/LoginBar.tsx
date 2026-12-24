import { Link, useNavigate } from "react-router-dom";
import LogoutButton from "./LogoutButton";
import "../../styles/loginbar.css";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { useIsGuest } from "../../hooks/useIsGuest";
import React from "react";

interface LoginBarProps {
  /** The session check has not finished: neither the greeting nor the sign-in buttons are known to be right yet. */
  authPending?: boolean;
}

export const LoginBar = ({ authPending = false }: LoginBarProps) => {
  const navigate = useNavigate();

  const username = useSelector((state: RootState) => state.user.username);

  const isLoggedIn = useSelector(
    (state: RootState) => state.user.isAuthenticated
  );

  const isGuest = useIsGuest();

  if (authPending) {
    return null;
  }

  return (
    <div className="login-bar">
      {isLoggedIn ? (
        <div className="logged-in-bar">
          <div className="welcome-text">
            <p>Welcome,&nbsp;</p>
            <Link to="/profile" className="username" title={username}>
              {username}
            </Link>
          </div>
          <LogoutButton />
        </div>
      ) : (
        <div className="signed-out-bar">
          <button
            className="login-button"
            onClick={() => navigate("/auth/login")}
          >
            Login
          </button>
          {/* The guest banner's shared button is the one sign-up action for a guest. */}
          {!isGuest && (
            <button
              className="signup-button"
              onClick={() => navigate("/auth/signup")}
            >
              Sign Up
            </button>
          )}
          {/* A guest session ends the way an account's does; a shared device starts afresh. */}
          {isGuest && <LogoutButton />}
        </div>
      )}
    </div>
  );
};

export default LoginBar;

import React from "react";
import { Link } from "react-router-dom";
import ReturnButton from "./ReturnButton";
import ActionButton from "../../ActionButton";
import type { useLogin } from "./useLogin";
import { usePlayAsGuest } from "../../../hooks/usePlayAsGuest";
import { useIsGuest } from "../../../hooks/useIsGuest";

const LoginForm: React.FC<{ login: ReturnType<typeof useLogin> }> = ({
  login
}) => {
  const guest = usePlayAsGuest();
  const isGuest = useIsGuest();

  return (
    <form onSubmit={login.handleLogin}>
      {login.loginError && <div className="error">{login.loginError}</div>}
      {login.notice && <div className="notice">{login.notice}</div>}
      <input
        type="text"
        value={login.username}
        onChange={(e) => login.setUsername(e.target.value)}
        placeholder="Username"
        required
      />
      <input
        type="password"
        value={login.password}
        onChange={(e) => login.setPassword(e.target.value)}
        placeholder="Password"
        required
      />
      <Link className="forgot-password" to="/auth/forgotpassword">
        Forgot Password?
      </Link>
      <div className="buttons-container">
        <ReturnButton />
        <ActionButton type="submit" variant="success" busy={login.busy}>
          Login
        </ActionButton>
      </div>
      <p className="register-message">
        Don&apos;t have an account? <Link to="/auth/signup">Sign up here!</Link>
      </p>
      {/* A guest is already in a session: only a visitor starts one here. */}
      {!isGuest && (
        <ActionButton
          variant="primary"
          className="guest-button"
          busy={guest.busy}
          onClick={guest.playAsGuest}
        >
          Play as guest
        </ActionButton>
      )}
    </form>
  );
};

export default LoginForm;

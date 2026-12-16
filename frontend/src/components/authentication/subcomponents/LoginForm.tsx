import React from "react";
import { Link } from "react-router-dom";
import ReturnButton from "./ReturnButton";
import ActionButton from "../../ActionButton";
import type { useLogin } from "./useLogin";

const LoginForm: React.FC<{ login: ReturnType<typeof useLogin> }> = ({
  login
}) => (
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
      <ActionButton type="submit" className="submit-button" busy={login.busy}>
        Login
      </ActionButton>
    </div>
    <p className="register-message">
      Don&apos;t have an account? <Link to="/auth/signup">Sign up here!</Link>
    </p>
  </form>
);

export default LoginForm;

import React, { useEffect, useState } from "react";
import "../../../styles/signuppage.css";
import PasswordChecklist from "./PasswordChecklist";
import ReturnButton from "./ReturnButton";
import ErrorList from "./ErrorList";
import { useSignup } from "./useSignup";
import { RootState } from "../../../redux/store";
import { useSelector } from "react-redux";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import ActionButton from "../../ActionButton";
import { withReturnPath } from "../../../utils/returnPath";

const SignupPage: React.FC = () => {
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [passwordConfirmation, setPasswordConfirmation] = useState<string>("");
  const { busy, errorMessages, handleRegister } = useSignup({
    email,
    username,
    password,
    passwordConfirmation
  });

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const loginUrl = withReturnPath("/auth/login", searchParams.get("next"));
  const isLoggedIn = useSelector(
    (state: RootState) => state.user.isAuthenticated
  );

  useEffect(() => {
    if (isLoggedIn) {
      navigate("/");
    }
  }, [isLoggedIn, navigate]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="signup-form-container">
        <form onSubmit={handleRegister}>
          <ErrorList messages={errorMessages} />
          <div>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              required
            />
          </div>
          <div>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
              required
            />
          </div>
          <div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              required
            />
          </div>
          <PasswordChecklist password={password} />
          <div>
            <input
              type="password"
              value={passwordConfirmation}
              onChange={(e) => setPasswordConfirmation(e.target.value)}
              placeholder="Confirm Password"
              required
            />
          </div>
          <p className="register-message">
            Have an account? <Link to={loginUrl}>Log in here!</Link>
          </p>
          <div className="buttons-container">
            <ReturnButton />
            <ActionButton type="submit" variant="success" busy={busy}>
              Register
            </ActionButton>
          </div>
        </form>
      </div>
    </motion.div>
  );
};

export default SignupPage;

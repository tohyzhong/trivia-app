import React, { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useSearchParams } from "react-router-dom";
import "../../../styles/loginpage.css";
import "../../../styles/auth-buttons.css";
import MfaStep from "./MfaStep";
import LoginForm from "./LoginForm";
import { useLogin } from "./useLogin";
import { RootState } from "../../../redux/store";
import { setError } from "../../../redux/errorSlice";
import { motion } from "framer-motion";
import { safeReturnPath } from "../../../utils/returnPath";
import { useSocket } from "../../../context/useSocket";

const ERROR_MESSAGES: Record<string, string> = {
  login_required: "You must be logged in to view this page."
};

const LoginPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const reason = searchParams.get("error") ?? "";
  const returnPath = safeReturnPath(searchParams.get("next"));
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const socket = useSocket();

  useEffect(() => {
    // Only a reason this page knows is shown: any other value would put a built-in object key in the toast.
    if (Object.hasOwn(ERROR_MESSAGES, reason)) {
      dispatch(
        setError({ errorMessage: ERROR_MESSAGES[reason], success: false })
      );
    }
  }, [reason, dispatch]);

  const login = useLogin(socket);

  const isLoggedIn = useSelector(
    (state: RootState) => state.user.isAuthenticated
  );

  useEffect(() => {
    if (isLoggedIn) navigate(returnPath, { replace: true });
  }, [isLoggedIn, returnPath, navigate]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="login-page">
        <div className="form-container">
          {login.codeStep ? (
            <MfaStep
              onSignedIn={login.signedIn}
              onCancel={login.leaveCodeStep}
            />
          ) : (
            <LoginForm login={login} />
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default LoginPage;

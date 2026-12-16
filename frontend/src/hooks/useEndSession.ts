import { useCallback, useEffect, useRef } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { logout } from "../redux/userSlice";

/** Signs the player out here and sends them to the sign-in page: the server has ended their session. */
export const useEndSession = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  // The latest navigate, so the handler keeps its identity as the location changes.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  return useCallback(() => {
    dispatch(logout());
    navigateRef.current("/auth/login?error=login_required", { replace: true });
  }, [dispatch]);
};

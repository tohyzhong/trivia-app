import { useDispatch } from "react-redux";
import { logout } from "../../redux/userSlice";
import { api } from "../../utils/api";

/** Ends the session in this browser; true when the server confirmed it. */
export const useLogoutRequest = () => {
  const dispatch = useDispatch();
  return async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
      dispatch(logout());
      return true;
    } catch (err) {
      console.error("Logout failed:", (err as Error).message);
      return false;
    }
  };
};

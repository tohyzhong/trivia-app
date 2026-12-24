import React from "react";
import { useNavigate } from "react-router-dom";
import { logout } from "../../redux/userSlice";
import { clearLobby } from "../../redux/lobbySlice";
import { useDispatch } from "react-redux";
import { setError } from "../../redux/errorSlice";
import { api, ApiError, failureOf } from "../../utils/api";
import { useIsGuest } from "../../hooks/useIsGuest";

const LogoutButton: React.FC = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const isGuest = useIsGuest();
  const label = isGuest ? "Leave guest" : "Logout";
  const handleLogout = async () => {
    try {
      await api("/api/auth/logout", {
        method: "POST",
        fallback: "An error occurred"
      });
      dispatch(logout());
      dispatch(clearLobby());
      navigate("/");
      window.location.reload();
    } catch (err) {
      console.error("Error logging out:", err);
      // Status 0: no answer came, so nothing was refused.
      const refused = err instanceof ApiError && err.status !== 0;
      const what = refused ? "Logout failed" : "Error logging out";
      dispatch(
        setError({
          errorMessage: `${what}: ${failureOf(err, String(err))}`,
          success: false
        })
      );
    }
  };

  return (
    <button
      onClick={handleLogout}
      className="logout-button"
      title={isGuest ? "End the guest session" : undefined}
      aria-label={isGuest ? "End the guest session" : undefined}
    >
      {label}
    </button>
  );
};

export default LogoutButton;

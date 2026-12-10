import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { setUser, logout } from "../redux/userSlice";
import { useLocation } from "react-router-dom";

const useAuth = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  const [isAuthChecked, setIsAuthChecked] = useState(false);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch(
          `${import.meta.env.VITE_API_URL}/api/auth/verify-token`,
          {
            method: "GET",
            credentials: "include"
          }
        );

        if (res.ok) {
          const data = await res.json();
          dispatch(
            setUser({
              username: data.username,
              email: data.email,
              verified: data.verified,
              chatBan: data.chatBan,
              gameBan: data.gameBan,
              role: data.role
            })
          );
        } else {
          if (res.status === 401) dispatch(logout());
          // The API's answers are not cached, so the browser keeps a request open until its body
          // has been read to the end.
          await res.text();
        }
      } catch (err) {
        // Only the server ending the session signs the player out. A request that did not get an
        // answer (cancelled by navigation, offline) or a server error says nothing about the session.
        console.warn("Auth check failed:", err);
      } finally {
        setIsAuthChecked(true);
      }
    };

    checkAuth();
  }, [location.pathname, dispatch]);

  return isAuthChecked;
};

export default useAuth;

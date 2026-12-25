import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { setGuest, setUser } from "../redux/userSlice";
import { clearLobby } from "../redux/lobbySlice";
import { clearError, setError } from "../redux/errorSlice";
import { useSocket } from "../context/useSocket";
import { api, ApiError } from "../utils/api";
import { useBusy } from "./useBusy";
import { useIsGuest } from "./useIsGuest";
import type { Me } from "./useAuth";

/** Starts a guest session, unless one is running, and opens the game modes. */
export const usePlayAsGuest = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const socket = useSocket();
  const isGuest = useIsGuest();
  const { busy, run } = useBusy();

  const startSession = async () => {
    const { username } = await api<{ username: string }>("/api/auth/guest", {
      method: "POST",
      fallback: "Could not start a guest session."
    });
    dispatch(clearError());
    // A lobby of an earlier session is not this guest's.
    dispatch(clearLobby());
    dispatch(setGuest(username));
    // The server refused the live connection without a session: open one that carries it.
    socket?.disconnect().connect();
  };

  // The server refuses a guest session to a browser signed in from another tab: take that sign-in up.
  const takeUpSignIn = async (refusal: unknown) => {
    if (!(refusal instanceof ApiError && refusal.status === 409)) throw refusal;
    const me = await api<Me>("/api/auth/me");
    if (me.guest !== false) throw refusal;
    dispatch(clearError());
    dispatch(clearLobby());
    dispatch(setUser(me));
    socket?.disconnect().connect();
  };

  const playAsGuest = () =>
    run(async () => {
      try {
        // A second session would orphan the guest's lobby and count against the hourly limit.
        if (!isGuest) await startSession().catch(takeUpSignIn);
        navigate("/play");
        // The page keeps the scroll of the one the button was on.
        window.scrollTo(0, 0);
      } catch (error) {
        dispatch(
          setError({
            errorMessage: (error as Error).message,
            success: false
          })
        );
      }
    });

  return { busy, playAsGuest };
};

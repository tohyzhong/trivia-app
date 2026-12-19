import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { RootState } from "../redux/store";
import { setGuest } from "../redux/userSlice";
import { clearLobby } from "../redux/lobbySlice";
import { clearError, setError } from "../redux/errorSlice";
import { useSocket } from "../context/useSocket";
import { api } from "../utils/api";
import { useBusy } from "./useBusy";

/** Starts a guest session, unless one is running, and opens the game modes. */
export const usePlayAsGuest = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const socket = useSocket();
  const isGuest = useSelector(
    (state: RootState) => state.user.role === "guest"
  );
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

  const playAsGuest = () =>
    run(async () => {
      try {
        // A second session would orphan the guest's lobby and count against the hourly limit.
        if (!isGuest) await startSession();
        navigate("/play");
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

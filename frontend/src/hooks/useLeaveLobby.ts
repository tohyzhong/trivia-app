import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../redux/store";
import { setError } from "../redux/errorSlice";
import { playClickSound } from "../utils/soundManager";
import { api, ApiError } from "../utils/api";

/** The one way a player leaves a lobby: tell the server, then run `onLeft`. */
export const useLeaveLobby = (lobbyId: string, onLeft: () => void) => {
  const dispatch = useDispatch();
  const player = useSelector((state: RootState) => state.user.username);

  /** `after` runs once the player is out, and not when leaving failed. */
  return async (after?: () => void) => {
    playClickSound();
    try {
      await api(`/api/lobby/leave/${lobbyId}`, {
        method: "POST",
        body: { player }
      });
    } catch (error) {
      // 404: the player is already out (a lost reply, a kick, a deleted lobby), which is what leaving asked for.
      if (!(error instanceof ApiError && error.status === 404)) {
        dispatch(
          setError({ errorMessage: "Error leaving lobby.", success: false })
        );
        return;
      }
    }
    onLeft();
    after?.();
  };
};

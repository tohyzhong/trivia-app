import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { setLobby } from "../../../redux/lobbySlice";
import { playClickSound } from "../../../utils/soundManager";
import { setError } from "../../../redux/errorSlice";
import { api, failureOf } from "../../../utils/api";
import { useBusy } from "../../../hooks/useBusy";

interface CreatedLobby {
  lobbyId: string;
  categories: string[];
  currency: number;
  powerups: object;
  status: string;
}

/** What picking a tile does: nothing yet, open the lobby list, or create a lobby of that type. */
export const useSubmodeClick = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const { run } = useBusy();

  const createLobby = async (gameType: string) => {
    const gameMode = gameType.split("-")[1];
    try {
      const data = await api<CreatedLobby>(
        `/api/${gameMode === "classic" ? "" : gameMode}lobby/create`,
        {
          method: "POST",
          body: { gameType, player: loggedInUser },
          fallback: "Failed to create lobby."
        }
      );

      dispatch(
        setLobby({
          lobbyId: data.lobbyId,
          categories: data.categories,
          currency: data.currency,
          powerups: data.powerups,
          status: data.status
        })
      );
      navigate(`/play/${data.lobbyId}`);
    } catch (error) {
      dispatch(
        setError({
          errorMessage: failureOf(
            error,
            "An error occured while creating the lobby"
          ),
          success: false
        })
      );
    }
  };

  return async (gameType: string) => {
    playClickSound();
    if (gameType === "Coming Soon...") return;
    if (gameType === "Browse") {
      navigate("/play/lobbies");
      return;
    }
    await run(() => createLobby(gameType));
  };
};

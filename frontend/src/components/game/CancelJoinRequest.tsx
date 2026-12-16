import React from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import "../../styles/gamelobby.css";
import { setError } from "../../redux/errorSlice";
import { api, ApiError, failureOf } from "../../utils/api";
import { useBusy } from "../../hooks/useBusy";

/** Withdraws the player's pending request and leaves the waiting screen for the lobby list. */
const CancelJoinRequest: React.FC<{ lobbyId: string }> = ({ lobbyId }) => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { run, busy } = useBusy();

  const cancelRequest = () =>
    run(async () => {
      const fallback = "Could not cancel your request.";
      try {
        await api(`/api/lobby/withdraw/${encodeURIComponent(lobbyId)}`, {
          method: "POST",
          fallback
        });
      } catch (err) {
        console.error(err);
        dispatch(
          setError({
            errorMessage: failureOf(err, fallback),
            success: false
          })
        );
        // 404: the lobby is gone, so there is nothing left to wait for.
        if (!(err instanceof ApiError && err.status === 404)) return;
      }
      navigate("/play/lobbies");
    });

  return (
    // The loader fills the screen, so the button sits over its lower part.
    <div className="game-lobby-buttons cancel-join-request">
      <button
        type="button"
        className="leave-button"
        onClick={cancelRequest}
        disabled={busy}
      >
        Cancel request
      </button>
    </div>
  );
};

export default CancelJoinRequest;

import { useEffect } from "react";
import { useSocket } from "../context/useSocket";
import { useMatch, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../redux/store";
import { clearLobby } from "../redux/lobbySlice";
import { setError } from "../redux/errorSlice";
import { useSocketEvent } from "./useSocketEvent";

export function useLobbySocketRedirect() {
  const socket = useSocket();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const heldLobby = useSelector((state: RootState) => state.lobby.lobbyId);
  const shownLobby = useMatch("/play/:lobbyId")?.params.lobbyId;

  // This account left or was kicked, here or in another tab: every tab forgets that lobby, and one
  // showing it goes where a leave goes.
  useSocketEvent("updateKick", (lobbyId: string) => {
    if (lobbyId === heldLobby) dispatch(clearLobby());
    // A typed address may differ in case, which the router accepts.
    if (shownLobby?.toLowerCase() === lobbyId.toLowerCase()) navigate("/play");
  });

  useEffect(() => {
    if (!socket) return;

    const handleApprove = (lobbyId: string) => {
      navigate(`/play/${lobbyId}`);
      dispatch(
        setError({
          errorMessage: "Your lobby join request was approved.",
          success: true
        })
      );
    };

    const handleKick = () => {
      dispatch(
        setError({
          errorMessage: "You were kicked from the lobby.",
          success: false
        })
      );
    };

    const handleReject = () => {
      dispatch(
        setError({
          errorMessage: "You were rejected from the lobby.",
          success: false
        })
      );
    };

    socket.on("approveUser", handleApprove);
    socket.on("kickUser", handleKick);
    socket.on("rejectUser", handleReject);

    return () => {
      socket.off("approveUser", handleApprove);
      socket.off("kickUser", handleKick);
      socket.off("rejectUser", handleReject);
    };
  }, [socket, navigate, dispatch]);
}

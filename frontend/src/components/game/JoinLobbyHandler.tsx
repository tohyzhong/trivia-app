import React, { useEffect, useRef, useState } from "react";
import { useSocketEvent } from "../../hooks/useSocketEvent";
import { useNavigate, useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import GameLoading from "./gamelobby/GameLoading";
import { useInitSound } from "../../hooks/useInitSound";
import SoundPage from "./subcomponents/SoundPage";
import "../../styles/game.css";
import { setError } from "../../redux/errorSlice";
import { motion } from "framer-motion";
import CurrencyBar from "./subcomponents/CurrencyBar";
import LobbyNotFound from "./gamelobby/LobbyNotFound";
import { api } from "../../utils/api";
import CancelJoinRequest from "./CancelJoinRequest";

const JoinLobbyHandler: React.FC = () => {
  useInitSound("Lobby");

  const [status, setStatus] = useState<"pending" | "approved" | "error">(
    "pending"
  );
  // Cancelling is offered only once the request is stored; before that there is nothing to withdraw.
  const [requested, setRequested] = useState(false);

  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { lobbyId } = useParams();

  // `navigate` changes identity with the path: reading it through a ref keeps one request per lobby.
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  });

  // Approval is handled app-wide by `useLobbySocketRedirect`.
  useEffect(() => {
    if (!lobbyId) return;

    const requestJoin = async () => {
      try {
        const data = await api<{ message?: string }>(
          `/api/lobby/requestjoin/${encodeURIComponent(lobbyId)}`,
          {
            method: "POST",
            fallback: "There was an error. Please try again later."
          }
        );

        if (data.message === "Already in lobby.") {
          setStatus("approved");
          navigateRef.current(`/play/${lobbyId}`);
        } else {
          setStatus("pending");
          setRequested(true);
        }
      } catch (err) {
        console.error(err);
        setStatus("error");
        dispatch(setError({ errorMessage: err.message, success: false }));
      }
    };

    requestJoin();
  }, [lobbyId, dispatch]);

  const backToPlay = () => navigate("/play");
  useSocketEvent("kickUser", backToPlay);
  useSocketEvent("rejectUser", backToPlay);

  // An approval sent while the socket was down is lost: on reconnect, ask where the player is.
  useSocketEvent("connect", async () => {
    if (status !== "pending") return;
    try {
      const data = await api<{ lobbyId?: string }>("/api/lobby/check");
      if (data.lobbyId) navigate(`/play/${data.lobbyId}`);
    } catch (err) {
      console.error(err);
    }
  });

  if (status === "error") return <LobbyNotFound />;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <SoundPage />
      {status === "pending" && (
        <GameLoading message="Waiting for host to approve your request..." />
      )}
      {status === "pending" && requested && (
        <CancelJoinRequest lobbyId={lobbyId} />
      )}
    </motion.div>
  );
};

export default JoinLobbyHandler;

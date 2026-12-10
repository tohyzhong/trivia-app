import React, { useEffect, useState } from "react";
import { useSocket } from "../../context/SocketContext";
import { useNavigate, useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import GameLoading from "./gamelobby/GameLoading";
import { useInitSound } from "../../hooks/useInitSound";
import { IoClose, IoSettingsOutline } from "react-icons/io5";
import { playClickSound } from "../../utils/soundManager";
import SoundSettings from "./subcomponents/SoundSettings";
import "../../styles/game.css";
import { setError } from "../../redux/errorSlice";
import { motion } from "framer-motion";
import CurrencyBar from "./subcomponents/CurrencyBar";
import LobbyNotFound from "./gamelobby/LobbyNotFound";
import { api } from "../../utils/api";

const JoinLobbyHandler: React.FC = () => {
  useInitSound("Lobby");
  const [isSoundPopupOpen, setIsSoundPopupOpen] = useState<boolean>(false);

  const [status, setStatus] = useState<
    "pending" | "approved" | "rejected" | "error"
  >("pending");

  const socket = useSocket();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { lobbyId } = useParams();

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
          navigate(`/play/${lobbyId}`);
        } else {
          setStatus("pending");
        }
      } catch (err) {
        console.error(err);
        setStatus("error");
        dispatch(setError({ errorMessage: err.message, success: false }));
      }
    };

    requestJoin();

    const backToPlay = () => navigate("/play");
    socket?.on("kickUser", backToPlay);
    socket?.on("rejectUser", backToPlay);

    return () => {
      socket?.off("kickUser", backToPlay);
      socket?.off("rejectUser", backToPlay);
    };
  }, [lobbyId]);

  // An approval sent while the socket was down is lost: on reconnect, ask where the player is.
  useEffect(() => {
    if (!socket || status !== "pending") return;
    const findLobby = async () => {
      try {
        const data = await api<{ lobbyId?: string }>("/api/lobby/check");
        if (data.lobbyId) navigate(`/play/${data.lobbyId}`);
      } catch (err) {
        console.error(err);
      }
    };
    socket.on("connect", findLobby);
    return () => {
      socket.off("connect", findLobby);
    };
  }, [socket, status, navigate]);

  useEffect(() => {
    if (status === "rejected") {
      dispatch(
        setError({
          errorMessage: "You were rejected from the lobby.",
          success: false
        })
      );
    }
  }, [status]);

  if (status === "error") return <LobbyNotFound />;

  if (status === "pending") {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
      >
        <CurrencyBar />
        <IoSettingsOutline
          onClick={() => {
            playClickSound();
            setIsSoundPopupOpen(true);
          }}
          className="sound-settings-icon"
        />
        <p className="hover-text-2 sound-settings-icon-text">Game Settings</p>

        {isSoundPopupOpen && (
          <div className="sound-settings-popup">
            <IoClose
              className="submode-select-close"
              onClick={() => {
                playClickSound();
                setIsSoundPopupOpen(false);
              }}
            />
            <SoundSettings />
          </div>
        )}
        <GameLoading message="Waiting for host to approve your request..." />
      </motion.div>
    );
  }

  return (
    <div>
      <IoSettingsOutline
        onClick={() => {
          playClickSound();
          setIsSoundPopupOpen(true);
        }}
        className="sound-settings-icon"
      />
      <p className="hover-text-2 sound-settings-icon-text">Game Settings</p>

      {isSoundPopupOpen && (
        <div className="sound-settings-popup">
          <IoClose
            className="submode-select-close"
            onClick={() => {
              playClickSound();
              setIsSoundPopupOpen(false);
            }}
          />
          <SoundSettings />
        </div>
      )}
    </div>
  );
};

export default JoinLobbyHandler;

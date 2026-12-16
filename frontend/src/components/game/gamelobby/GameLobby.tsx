import React from "react";

import "../../../styles/gamelobby.css";
import GameSettings from "./GameSettings";
import GameUsers from "./GameUsers";
import GameChat from "./GameChat";

import { useInitSound } from "../../../hooks/useInitSound";
import SoundPage from "../subcomponents/SoundPage";
import { motion } from "framer-motion";
import CurrencyBar from "../subcomponents/CurrencyBar";
import type { ChatMessage, GameSetting } from "../../../types/lobby";

interface GameLobbyProps {
  lobbyId: string;
  lobbySettings: GameSetting;
  lobbyUsers: { [key: string]: { [key: string]: boolean | string } };
  joinRequests: { [key: string]: { [key: string]: boolean | string } };
  lobbyChat: ChatMessage[];
  profilePictures: { [username: string]: string };
  gameType: string;
  handleLeave: () => void;
  host: string;
}

const GameLobby: React.FC<GameLobbyProps> = (props) => {
  useInitSound("Lobby");

  // Lobby details
  const {
    lobbyId,
    lobbySettings,
    lobbyUsers,
    joinRequests,
    lobbyChat,
    profilePictures,
    gameType,
    handleLeave,
    host
  } = props;

  // The screen waits for the lobby's details.
  if (!(lobbyId && lobbySettings && lobbyUsers && lobbyChat)) return <></>;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <div className="game-lobby-full">
        <div className="game-lobby-container">
          <GameSettings
            lobbyId={lobbyId}
            gameSettings={lobbySettings}
            host={host}
            gameType={gameType}
          />
          <GameUsers
            lobbyId={lobbyId}
            usernames={lobbyUsers}
            profilePictures={profilePictures}
            joinRequests={joinRequests}
            gameType={gameType}
            handleLeave={handleLeave}
            host={host}
          />
          <GameChat
            lobbyId={lobbyId}
            chatMessages={lobbyChat}
            profilePictures={profilePictures}
          />
        </div>

        <SoundPage />
      </div>
    </motion.div>
  );
};

export default GameLobby;

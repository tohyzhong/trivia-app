import React, { useState } from "react";
import "../../styles/game.css";
import ModeSelect from "./subcomponents/ModeSelect";
import SoundPage from "./subcomponents/SoundPage";

import { useInitSound } from "../../hooks/useInitSound";
import { motion } from "framer-motion";
import CurrencyBar from "./subcomponents/CurrencyBar";
import { modes, multiplayerSubmodes, soloSubmodes } from "./gameModes";
import ModeCard from "./ModeCard";
import MainpageLinks from "./MainpageLinks";
import JoinWithCode from "./gamelobby/JoinWithCode";

export const GameMainpage: React.FC = () => {
  useInitSound("Lobby");

  const [popupMode, setPopupMode] = useState<string>("");
  const [isPopupOpen, setIsPopupOpen] = useState<boolean>(false);
  const [isSoundPopupOpen, setIsSoundPopupOpen] = useState<boolean>(false);

  const handleModeClick = (mode: string) => {
    setPopupMode(mode);
    setIsPopupOpen(true);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <div
        className={`game-mainpage ${isSoundPopupOpen ? "dimmed-background" : ""}`}
      >
        {isPopupOpen && (
          <ModeSelect
            mode={popupMode}
            submodes={
              popupMode === "Solo Mode" ? soloSubmodes : multiplayerSubmodes
            }
            setActive={setIsPopupOpen}
          />
        )}
        <div className="welcome-message">
          <h1>Welcome to The Rizz Quiz</h1>
          <p>Select a game mode below</p>
        </div>
        <JoinWithCode />
        <div className="mode-selection">
          {modes.map((mode) => (
            <ModeCard
              key={mode.name}
              {...mode}
              disabled={isSoundPopupOpen}
              onSelect={handleModeClick}
            />
          ))}
        </div>
        <SoundPage hoverClass="hover-text" onOpenChange={setIsSoundPopupOpen} />

        <MainpageLinks />
      </div>
    </motion.div>
  );
};

export default GameMainpage;

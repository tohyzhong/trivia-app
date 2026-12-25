import React, { useState } from "react";
import { Link } from "react-router-dom";
import { playClickSound } from "../../utils/soundManager";
import "../../styles/game.css";
import "../../styles/phone-play.css";
import "../../styles/ActionButton.css";
import ModeSelect from "./subcomponents/ModeSelect";
import SoundPage from "./subcomponents/SoundPage";

import { useInitSound } from "../../hooks/useInitSound";
import { motion } from "framer-motion";
import CurrencyBar from "./subcomponents/CurrencyBar";
import { multiplayerSubmodes, soloSubmodes } from "./gameModes";
import { useModeCards } from "./useModeCards";
import ModeCard from "./ModeCard";
import MainpageLinks from "./MainpageLinks";
import JoinWithCode from "./gamelobby/JoinWithCode";
import HowToPlay from "./HowToPlay";

export const GameMainpage: React.FC = () => {
  useInitSound("Lobby");

  const [popupMode, setPopupMode] = useState<string>("");
  const [isPopupOpen, setIsPopupOpen] = useState<boolean>(false);
  const [isSoundPopupOpen, setIsSoundPopupOpen] = useState<boolean>(false);

  const handleModeClick = (mode: string) => {
    setPopupMode(mode);
    setIsPopupOpen(true);
  };
  const cards = useModeCards(handleModeClick);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <HowToPlay />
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
        <Link
          className="action-button primary daily-entry"
          to="/daily"
          onClick={playClickSound}
        >
          Daily Meme
        </Link>
        <div className="mode-selection">
          {cards.map((card) => (
            <ModeCard key={card.name} {...card} disabled={isSoundPopupOpen} />
          ))}
        </div>
        <div className="mainpage-shortcuts">
          <SoundPage
            hoverClass="hover-text"
            onOpenChange={setIsSoundPopupOpen}
          />
          <MainpageLinks />
        </div>
      </div>
    </motion.div>
  );
};

export default GameMainpage;

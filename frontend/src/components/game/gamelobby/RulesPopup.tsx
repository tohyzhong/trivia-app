import React from "react";
import { IoClose } from "react-icons/io5";
import { playClickSound } from "../../../utils/soundManager";
import { useBackdropClose } from "../useBackdropClose";
import { gameDescription } from "./gameRules";

interface RulesPopupProps {
  gameType: string;
  onClose: () => void;
}

const RulesPopup: React.FC<RulesPopupProps> = ({ gameType, onClose }) => {
  useBackdropClose(".popup-overlay", ".popup-content", onClose);
  const description = gameDescription(gameType);

  return (
    <div className="popup-overlay">
      <div className="popup-content">
        <IoClose
          className="close-popup-overlay"
          onClick={() => {
            playClickSound();
            onClose();
          }}
        />
        <div className="game-description">
          {description ? (
            <>
              <h2>{description.title}</h2>
              <p className="bold-text">Rules:</p>
              {description.rules.map((rule, index) => (
                <p key={rule} className="tabbed-text">
                  {index + 1}. {rule}
                </p>
              ))}
              <p className="bold-text">Stats Earnable:</p>
              <p className="tabbed-text">
                Profile & Leaderboard: {description.leaderboard}
              </p>
              <p className="tabbed-text">
                Match History: {description.history}
              </p>
              <p className="bold-text">Coins Earnable:</p>
              <p className="tabbed-text">{description.coins}</p>
            </>
          ) : (
            <p>Select a mode to see the description.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default RulesPopup;

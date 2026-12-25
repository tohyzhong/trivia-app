import React, { useLayoutEffect, useRef } from "react";
import { IoClose } from "react-icons/io5";
import { playClickSound } from "../../../utils/soundManager";
import { useBackdropClose } from "../useBackdropClose";
import { gameDescription } from "./gameRules";
import type { GameSetting } from "../../../types/lobby";

interface RulesPopupProps {
  gameType: string;
  /** The settings the rules are read for. */
  settings?: GameSetting;
  onClose: () => void;
}

const RulesPopup: React.FC<RulesPopupProps> = ({
  gameType,
  settings,
  onClose
}) => {
  useBackdropClose(".popup-overlay", ".popup-content", onClose);
  const description = gameDescription(
    gameType,
    settings?.ruleset,
    settings?.teams
  );
  const dialog = useRef<HTMLDialogElement>(null);

  // Modal, so the browser keeps focus inside; closed before removal, so it hands focus back.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="popup-overlay"
      aria-label="Scoring rules"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {/* First to take the focus, and it scrolls: the keyboard reads the rules at once. */}
      <div className="popup-content" tabIndex={0}>
        <button
          type="button"
          className="close-popup-overlay"
          aria-label="Close"
          onClick={() => {
            playClickSound();
            onClose();
          }}
        >
          <IoClose aria-hidden="true" />
        </button>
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
    </dialog>
  );
};

export default RulesPopup;

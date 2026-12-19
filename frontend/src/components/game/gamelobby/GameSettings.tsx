import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { IoInformationCircleOutline } from "react-icons/io5";
import { playClickSound } from "../../../utils/soundManager";

import type { GameSetting } from "../../../types/lobby";
import RulesPopup from "./RulesPopup";
import SettingsFields from "./SettingsFields";
import CategorySettings from "./CategorySettings";
import type { SettingsDraft } from "./useSettingsDraft";
import { gameModeOf, useSaveSettings } from "./useSaveSettings";
import FoldToggle, { type Fold } from "./FoldToggle";

interface GameSettingsProps {
  gameSettings: GameSetting;
  lobbyId: string;
  host: string;
  gameType: string;
  draft: SettingsDraft;
  fold?: Fold;
}

const UnsavedNotice = () => <p className="unsaved-notice">Unsaved changes</p>;

/** Update Settings, with the notice and the way back while something is unsaved. */
const Footer = (props: {
  unsaved: boolean;
  hidden: boolean;
  onSave: () => void;
  onUndo: () => void;
}) => (
  <div className="game-lobby-settings-footer" hidden={props.hidden}>
    {props.unsaved && <UnsavedNotice />}
    <button
      className={`save-settings-button ${props.unsaved ? "" : "disabled"}`}
      onClick={props.onSave}
    >
      Update Settings
    </button>
    {props.unsaved && (
      <button className="undo-settings-button" onClick={props.onUndo}>
        Undo Changes
      </button>
    )}
  </div>
);

/** The settings in one line, for the folded section. */
const Summary = ({
  settings,
  gameMode
}: {
  settings: GameSetting;
  gameMode: string;
}) => (
  <p className="fold-summary">
    {gameMode === "classic" ? "Classic" : "Knowledge"} · {settings.numQuestions}{" "}
    questions · {settings.timePerQuestion} s · difficulty {settings.difficulty}
  </p>
);

const GameSettings: React.FC<GameSettingsProps> = ({
  gameSettings,
  lobbyId,
  host,
  gameType,
  draft,
  fold
}) => {
  const folded = fold !== undefined && !fold.open;
  const localUsername = useSelector((state: RootState) => state.user.username);
  const readOnly = host !== localUsername;

  const lobbyType = gameType.split("-")[0];
  const gameMode = gameModeOf(gameType);

  const { settings, handleChange, isCommunitySelected } = draft;
  const unsaved = !readOnly && draft.changes.length > 0;
  const saveSettings = useSaveSettings(lobbyId, gameMode);
  const [isPopupOpen, setIsPopupOpen] = useState<boolean>(false);

  const handleSaveSettings = async () => {
    if (!unsaved) return;
    playClickSound();
    await saveSettings(settings, isCommunitySelected);
  };

  const handleUndo = () => {
    playClickSound();
    draft.undo();
  };

  return (
    <div className="game-lobby-settings">
      <div className="game-lobby-settings-header">
        <h1>
          Lobby Settings - {gameMode === "classic" ? "Classic " : "Knowledge "}
          <button
            type="button"
            className="rules-button"
            aria-label="Scoring rules"
            onClick={() => setIsPopupOpen(true)}
          >
            <IoInformationCircleOutline size={20} aria-hidden="true" />
          </button>
        </h1>
        {folded && unsaved && <UnsavedNotice />}
        {fold && <FoldToggle label="Settings" {...fold} />}
      </div>
      {folded && <Summary settings={gameSettings} gameMode={gameMode} />}

      {isPopupOpen && (
        <RulesPopup gameType={gameType} onClose={() => setIsPopupOpen(false)} />
      )}

      <div className="game-lobby-settings-content" hidden={folded}>
        {readOnly && (
          <div className="disabled-overlay">
            <h3 className="disabled-text">
              Only the host can change the settings.
            </h3>
          </div>
        )}
        <SettingsFields
          settings={settings}
          lobbyType={lobbyType}
          disabled={readOnly}
          onChange={handleChange}
        />
        <CategorySettings
          gameMode={gameMode}
          selected={settings.categories}
          isCommunitySelected={isCommunitySelected}
          disabled={readOnly}
          onChange={handleChange}
        />
      </div>
      <Footer
        unsaved={unsaved}
        hidden={folded}
        onSave={handleSaveSettings}
        onUndo={handleUndo}
      />
    </div>
  );
};

export default GameSettings;

import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { IoInformationCircleOutline } from "react-icons/io5";
import { playClickSound } from "../../../utils/soundManager";

import type { GameSetting } from "../../../types/lobby";
import RulesPopup from "./RulesPopup";
import SettingsFields from "./SettingsFields";
import CategorySettings from "./CategorySettings";
import { useSettingsDraft } from "./useSettingsDraft";
import { useSaveSettings } from "./useSaveSettings";

interface GameSettingsProps {
  gameSettings: GameSetting;
  lobbyId: string;
  host: string;
  gameType: string;
}

const GameSettings: React.FC<GameSettingsProps> = ({
  gameSettings,
  lobbyId,
  host,
  gameType
}) => {
  const localUsername = useSelector((state: RootState) => state.user.username);
  const readOnly = host !== localUsername;

  const lobbyType = gameType.split("-")[0];
  const gameMode = gameType.split("-")[1];

  const { settings, handleChange, isCommunitySelected, settingsChanged } =
    useSettingsDraft(gameSettings);
  const saveSettings = useSaveSettings(lobbyId, gameMode);
  const [isPopupOpen, setIsPopupOpen] = useState<boolean>(false);

  const handleSaveSettings = async () => {
    if (!settingsChanged) return;
    playClickSound();
    await saveSettings(settings, isCommunitySelected);
  };

  return (
    <div className="game-lobby-settings">
      <div className="game-lobby-settings-header">
        <h1>
          Lobby Settings - {gameMode === "classic" ? "Classic " : "Knowledge "}
          <IoInformationCircleOutline
            size={20}
            style={{
              cursor: "pointer",
              marginLeft: "10px",
              verticalAlign: "middle"
            }}
            onClick={() => setIsPopupOpen(true)}
          />
        </h1>
      </div>

      {isPopupOpen && (
        <RulesPopup gameType={gameType} onClose={() => setIsPopupOpen(false)} />
      )}

      <div className="game-lobby-settings-content">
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
      <div className="game-lobby-settings-footer">
        <button
          className={`save-settings-button ${settingsChanged ? "" : "disabled"}`}
          onClick={handleSaveSettings}
        >
          Update Settings
        </button>
      </div>
    </div>
  );
};

export default GameSettings;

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
import { rulesetName } from "./gameRules";
import { useScoringRefusal } from "./useScoringRefusal";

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
    {settings.ruleset &&
      settings.ruleset !== "points" &&
      ` · ${rulesetName(settings.ruleset)}`}
    {settings.teams && " · Teams"}
  </p>
);

/** The section's title with the way to the rules, and the fold control. */
const Header = (props: {
  gameMode: string;
  unsavedWhileFolded: boolean;
  fold?: Fold;
  onRules: () => void;
}) => (
  <div className="game-lobby-settings-header">
    <h1>
      Lobby Settings - {props.gameMode === "classic" ? "Classic" : "Knowledge"}
    </h1>
    <button
      type="button"
      className="rules-button"
      aria-label="Scoring rules"
      onClick={props.onRules}
    >
      <IoInformationCircleOutline size={20} aria-hidden="true" />
    </button>
    {props.unsavedWhileFolded && <UnsavedNotice />}
    {props.fold && <FoldToggle label="Settings" {...props.fold} />}
  </div>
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
  const scoring = useScoringRefusal(settings.ruleset, gameSettings.ruleset);

  const handleSaveSettings = async () => {
    if (!unsaved) return;
    playClickSound();
    scoring.forget();
    await saveSettings(settings, isCommunitySelected, scoring.note);
  };

  const handleUndo = () => {
    playClickSound();
    draft.undo();
  };

  return (
    <div className="game-lobby-settings">
      <Header
        gameMode={gameMode}
        unsavedWhileFolded={folded && unsaved}
        fold={fold}
        onRules={() => setIsPopupOpen(true)}
      />
      {folded && <Summary settings={gameSettings} gameMode={gameMode} />}

      {isPopupOpen && (
        <RulesPopup
          gameType={gameType}
          // The host reads about what they are choosing, everyone else about what is set.
          settings={readOnly ? gameSettings : settings}
          onClose={() => setIsPopupOpen(false)}
        />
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
          gameType={gameType}
          disabled={readOnly}
          onChange={handleChange}
          onRuleset={draft.chooseRuleset}
          rulesetRefusal={scoring.refusal}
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

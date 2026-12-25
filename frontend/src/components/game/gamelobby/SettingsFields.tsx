import React, { useId } from "react";
import type { GameSetting, Ruleset } from "../../../types/lobby";
import ScoringSetting from "./ScoringSetting";
import TeamsSetting from "./TeamsSetting";
import { maxLivesOf } from "../quiz/livesView";

type ChangeHandler = (e: React.ChangeEvent<HTMLInputElement>) => void;

interface NumberSettingProps {
  label: string;
  name: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: ChangeHandler;
}

const NumberSetting: React.FC<NumberSettingProps> = ({ label, ...input }) => {
  const id = useId();
  return (
    <div className="game-lobby-settings-item">
      <label htmlFor={id}>{label}</label>
      <input type="number" id={id} {...input} />
    </div>
  );
};

/** The lives each player starts with, in Last Meme Standing only. */
const LivesSetting = ({
  settings,
  disabled,
  onChange
}: {
  settings: GameSetting;
  disabled: boolean;
  onChange: ChangeHandler;
}) =>
  settings.ruleset === "lives" ? (
    <NumberSetting
      label="Lives (1 to 5):"
      name="lives"
      value={maxLivesOf(settings)}
      min={1}
      max={5}
      disabled={disabled}
      onChange={onChange}
    />
  ) : null;

/** Whether the lobby is listed for anyone to join; a solo lobby has no such choice. */
const VisibilitySetting = (props: {
  lobbyType: string;
  checked: boolean;
  disabled: boolean;
  onChange: ChangeHandler;
}) => (
  <div className="game-lobby-settings-item">
    {props.lobbyType !== "solo" && (
      <>
        <label>Lobby Visibility:</label>

        <div className="game-lobby-public-checkbox">
          <label>
            <input
              type="checkbox"
              name="publicVisible"
              checked={props.checked}
              onChange={props.onChange}
              disabled={props.disabled}
            />
            Public
          </label>
        </div>
      </>
    )}
  </div>
);

interface SettingsFieldsProps {
  settings: GameSetting;
  /** The lobby's mode, "solo", "coop" or "versus". */
  lobbyType: string;
  /** The lobby's whole type, "<mode>-<format>": the scoring chooser needs the format too. */
  gameType: string;
  disabled: boolean;
  onChange: ChangeHandler;
  onRuleset: (ruleset: Ruleset) => void;
  rulesetRefusal?: string;
}

/** The settings every game type has: name, visibility, the three numbers and the scoring. */
const SettingsFields: React.FC<SettingsFieldsProps> = ({
  settings,
  lobbyType,
  gameType,
  disabled,
  onChange,
  onRuleset,
  rulesetRefusal
}) => {
  const nameId = useId();
  return (
    <>
      <div className="game-lobby-settings-item">
        <label htmlFor={nameId}>Lobby Name:</label>
        <input
          id={nameId}
          type="text"
          name="name"
          value={settings.name || ""}
          onChange={onChange}
          disabled={disabled}
          minLength={5}
          maxLength={30}
        />
      </div>
      <VisibilitySetting
        lobbyType={lobbyType}
        checked={settings.publicVisible || false}
        disabled={disabled}
        onChange={onChange}
      />
      <NumberSetting
        label="Number of Questions:"
        name="numQuestions"
        value={settings.numQuestions}
        min={3}
        max={20}
        disabled={disabled}
        onChange={onChange}
      />
      <NumberSetting
        label="Time Limit:"
        name="timePerQuestion"
        value={settings.timePerQuestion}
        min={5}
        max={60}
        disabled={disabled}
        onChange={onChange}
      />
      <NumberSetting
        label="Difficulty:"
        name="difficulty"
        value={settings.difficulty}
        min={1}
        max={5}
        disabled={disabled}
        onChange={onChange}
      />
      <ScoringSetting
        ruleset={settings.ruleset}
        lobbyType={gameType}
        teams={Boolean(settings.teams)}
        disabled={disabled}
        refusal={rulesetRefusal}
        onChoose={onRuleset}
      />
      <TeamsSetting
        lobbyType={lobbyType}
        settings={settings}
        disabled={disabled}
        onChange={onChange}
      />
      <LivesSetting
        settings={settings}
        disabled={disabled}
        onChange={onChange}
      />
    </>
  );
};

export default SettingsFields;

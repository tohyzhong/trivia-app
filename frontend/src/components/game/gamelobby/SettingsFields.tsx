import React, { useId } from "react";
import type { GameSetting } from "../../../types/lobby";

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

interface SettingsFieldsProps {
  settings: GameSetting;
  lobbyType: string;
  disabled: boolean;
  onChange: ChangeHandler;
}

/** The settings every game type has: name, visibility and the three numbers. */
const SettingsFields: React.FC<SettingsFieldsProps> = ({
  settings,
  lobbyType,
  disabled,
  onChange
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
      <div className="game-lobby-settings-item">
        {lobbyType !== "solo" && (
          <>
            <label>Lobby Visibility:</label>

            <div className="game-lobby-public-checkbox">
              <label>
                <input
                  type="checkbox"
                  name="publicVisible"
                  checked={settings.publicVisible || false}
                  onChange={onChange}
                  disabled={disabled}
                />
                Public
              </label>
            </div>
          </>
        )}
      </div>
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
    </>
  );
};

export default SettingsFields;

import React from "react";
import type { GameSetting } from "../../../types/lobby";
import { TEAM_RULESETS } from "./teams";
import "../../../styles/teams.css";

interface TeamsSettingProps {
  lobbyType: string;
  settings: GameSetting;
  disabled: boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

/** The switch that splits a versus lobby into two teams. */
const TeamsSetting: React.FC<TeamsSettingProps> = ({
  lobbyType,
  settings,
  disabled,
  onChange
}) => {
  // Also shown while on, so that the host can always turn it off.
  const offered =
    TEAM_RULESETS.has(settings.ruleset ?? "points") || settings.teams;
  if (lobbyType !== "versus" || !offered) return null;
  return (
    <div className="game-lobby-settings-item">
      <span>Teams:</span>
      <label className="teams-switch">
        <input
          type="checkbox"
          role="switch"
          name="teams"
          aria-label="Teams"
          checked={Boolean(settings.teams)}
          onChange={onChange}
          disabled={disabled}
        />
        {settings.teams ? "On" : "Off"}
      </label>
    </div>
  );
};

export default TeamsSetting;

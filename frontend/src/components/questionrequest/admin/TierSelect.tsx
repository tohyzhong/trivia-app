import React from "react";
import { CROWD_TIER_NAMES } from "../../game/gamelobby/gameRules";
import type { CrowdTier } from "../../../types/lobby";

/** The choice of one of the five rarity tiers, shared by the editor and the suggestion queue. */
const TierSelect: React.FC<{
  value: CrowdTier | "";
  label: string;
  onChange: (tier: CrowdTier) => void;
}> = ({ value, label, onChange }) => (
  <select
    aria-label={label}
    value={value}
    onChange={(e) => onChange(e.target.value as CrowdTier)}
  >
    {value === "" && <option value="">Choose tier</option>}
    {Object.entries(CROWD_TIER_NAMES).map(([tier, name]) => (
      <option key={tier} value={tier}>
        {name}
      </option>
    ))}
  </select>
);

export default TierSelect;

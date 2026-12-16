import React from "react";

interface ModeButtonsProps {
  modes: string[];
  current: string;
  onSelect: (mode: string) => void;
}

/** One button per question type; the current one is marked. */
const ModeButtons: React.FC<ModeButtonsProps> = ({
  modes,
  current,
  onSelect
}) => (
  <div className="buttons-container">
    {modes.map((mode) => (
      <button
        key={mode}
        className={`mode-select-buttons ${mode === current ? "selected" : ""}`}
        onClick={() => onSelect(mode)}
      >
        {mode}
      </button>
    ))}
  </div>
);

export default ModeButtons;

import React from "react";
import { Link } from "react-router-dom";
import { playClickSound } from "../../utils/soundManager";

interface ModeCardProps {
  name: string;
  description: string;
  logo: string;
  buttonText: string;
  disabled: boolean;
  onSelect: (name: string) => void;
}

const ModeCard: React.FC<ModeCardProps> = ({
  name,
  description,
  logo,
  buttonText,
  disabled,
  onSelect
}) => (
  <div className="mode-card">
    <img src={logo} alt={`${name} logo`} className="mode-logo" />
    <h2 className="mode-name">{name}</h2>
    <p className="mode-description">{description}</p>
    {name === "Leaderboard" ? (
      <Link to="/leaderboard">
        <button
          className="mode-play-button"
          onClick={() => {
            playClickSound();
          }}
          disabled={disabled}
        >
          {buttonText}
        </button>
      </Link>
    ) : (
      <button
        className="mode-play-button"
        onClick={() => {
          playClickSound();
          onSelect(name);
        }}
        disabled={disabled}
      >
        {buttonText}
      </button>
    )}
  </div>
);

export default ModeCard;

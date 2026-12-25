import React from "react";
import { Link } from "react-router-dom";
import { playClickSound } from "../../utils/soundManager";
import "../../styles/first-visit.css";

interface ModeCardProps {
  name: string;
  description: string;
  rule?: string;
  logo: string;
  buttonText: string;
  disabled: boolean;
  /** The description says why, so it stays on a phone. */
  locked?: boolean;
  onSelect: (name: string) => void;
}

const ModeCard: React.FC<ModeCardProps> = ({
  name,
  description,
  rule,
  logo,
  buttonText,
  disabled,
  locked,
  onSelect
}) => (
  <div className={locked ? "mode-card locked" : "mode-card"}>
    <img src={logo} alt={`${name} logo`} className="mode-logo" />
    <h2 className="mode-name">{name}</h2>
    <p className="mode-description">{description}</p>
    {/* Also on a card without a rule, so the buttons under the cards stay level. */}
    <p className="mode-rule">{rule}</p>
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

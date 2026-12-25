import React from "react";
import "../../styles/cosmetics.css";
import { titleLook } from "./cosmeticLooks";
import TitleCrest from "./TitleCrest";

/** A player's title as a plate: its emblem, then its name. */
const TitlePlate: React.FC<{ title?: string }> = ({ title }) => {
  const look = titleLook(title);
  if (!look) return null;
  return (
    <span className={`cosmetic-plate cosmetic-plate--${look.plate}`}>
      <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
        <TitleCrest look={look} at={[12, 12]} width={24} />
      </svg>
      <span>{look.name}</span>
    </span>
  );
};

export default TitlePlate;

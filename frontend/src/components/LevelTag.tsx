import React from "react";
import "../styles/LevelTag.css";

/** A player's level beside their name; nothing where none is known. */
const LevelTag: React.FC<{ level?: number }> = ({ level }) =>
  level ? <span className="level-tag">Lv {level}</span> : null;

export default LevelTag;

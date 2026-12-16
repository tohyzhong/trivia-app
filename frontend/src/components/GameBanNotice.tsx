import React from "react";

/** Shown in place of an action a game-banned account may not take; reuses the app's error text style. */
const GameBanNotice: React.FC = () => (
  <div className="error-message">
    <p>
      Your account is banned from the game. Contact support if you think this is
      a mistake.
    </p>
  </div>
);

export default GameBanNotice;

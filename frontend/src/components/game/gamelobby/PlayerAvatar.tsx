import React from "react";
import PlayerLook from "../../cosmetics/PlayerLook";
import type { Badge } from "../../cosmetics/badge";

interface PlayerAvatarProps {
  username: string;
  /** What is written beside the picture, where it says more than the name. */
  shown?: string;
  picture: string | undefined;
  ready: boolean | undefined;
  badge?: Badge;
  /** The signed-in player's own row says so. */
  isSelf?: boolean;
}

/** A player in the score summary, their picture greyed and ticked once they are ready. */
const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  username,
  shown = username,
  picture,
  ready,
  badge,
  isSelf
}) => (
  <div className={`strip-player${ready ? " strip-player--ready" : ""}`}>
    {/* 40 px: the smallest that shows the numbered star. No room here for a title plate. */}
    <PlayerLook
      name={shown}
      badge={badge}
      picture={picture}
      size={40}
      plate={false}
    >
      {isSelf && <span className="strip-you">You</span>}
    </PlayerLook>
    {ready && <div className="ready-tick">✓</div>}
  </div>
);

export default PlayerAvatar;

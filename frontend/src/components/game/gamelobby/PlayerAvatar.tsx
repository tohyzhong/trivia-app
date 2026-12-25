import React from "react";
import { pictureProps } from "../../../utils/pictureSrc";

interface PlayerAvatarProps {
  username: string;
  picture: string | undefined;
  ready: boolean | undefined;
}

/** A player's picture in the score summary, greyed and ticked once they are ready. */
const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  username,
  picture,
  ready
}) => (
  <div className="avatar-wrapper">
    <img
      {...pictureProps(picture)}
      alt={username}
      className={`player-avatar ${ready ? "greyscale-avatar" : ""}`}
    />
    {ready && <div className="ready-tick">✓</div>}
  </div>
);

export default PlayerAvatar;

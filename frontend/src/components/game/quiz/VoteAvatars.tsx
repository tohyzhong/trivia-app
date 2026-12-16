import React from "react";
import defaultAvatar from "../../../assets/default-avatar.jpg";

const MAX_VISIBLE = 5;

interface VoteAvatarsProps {
  voters: string[];
  profilePictures: { [username: string]: string };
}

/** The avatars of one option's voters; past the limit the rest are counted and named on hover. */
const VoteAvatars: React.FC<VoteAvatarsProps> = ({
  voters,
  profilePictures
}) => {
  const extraCount = voters.length - MAX_VISIBLE;

  return (
    <div className="vote-avatars">
      {voters.slice(0, MAX_VISIBLE).map((username) => (
        <div className="avatar-wrapper" key={username} title={username}>
          <img
            src={profilePictures[username] || defaultAvatar}
            alt={username}
            className="avatar-img"
          />
        </div>
      ))}

      {extraCount > 0 && (
        <div
          className="avatar-wrapper extra-voters"
          title={voters.slice(MAX_VISIBLE).join(", ")}
        >
          +{extraCount} more
        </div>
      )}
    </div>
  );
};

export default VoteAvatars;

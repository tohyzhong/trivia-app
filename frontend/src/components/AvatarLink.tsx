import React from "react";
import { Link } from "react-router-dom";
import defaultAvatar from "../assets/default-avatar.jpg";
import { pictureSrc } from "../utils/pictureSrc";

interface AvatarLinkProps {
  username: string;
  picture: string | undefined;
  alt: string;
  className?: string;
}

const SIZE = { width: "40px", height: "40px" };

/** A grid cell's round picture that opens the profile; a missing or broken picture shows the default one. */
const AvatarLink: React.FC<AvatarLinkProps> = ({
  username,
  picture,
  alt,
  className
}) => (
  <Link className={className} to={`/profile/${username}`} style={SIZE}>
    <img
      src={pictureSrc(picture)}
      alt={alt}
      onError={(e) => (e.currentTarget.src = defaultAvatar)}
      style={{
        ...SIZE,
        borderRadius: "50%",
        cursor: "pointer",
        objectFit: "cover"
      }}
    />
  </Link>
);

export default AvatarLink;

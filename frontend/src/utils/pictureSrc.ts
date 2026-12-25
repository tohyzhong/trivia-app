import type React from "react";
import defaultAvatar from "../assets/default-avatar.jpg";
import { API_URL } from "./api";

/**
 * The address to show a stored picture from. An uploaded one is a path on the API server; an
 * outside address is used as it is; a player without a picture gets the default one.
 */
export const pictureSrc = (stored: string | undefined): string => {
  if (!stored) return defaultAvatar;
  return stored.startsWith("/api/pictures/") ? `${API_URL}${stored}` : stored;
};

/**
 * The attributes of an `<img>` of a stored player picture: one that does not load gives way to the
 * default avatar.
 */
export const pictureProps = (stored: string | undefined) => ({
  src: pictureSrc(stored),
  onError: ({ currentTarget }: React.SyntheticEvent<HTMLImageElement>) => {
    // Once: a default avatar that fails too would otherwise be asked for without end.
    if (currentTarget.getAttribute("src") !== defaultAvatar)
      currentTarget.src = defaultAvatar;
  }
});

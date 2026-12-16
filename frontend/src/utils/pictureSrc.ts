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

import defaultAvatar from "../assets/default-avatar.jpg";

/** The address to show a stored picture from; a player without a picture gets the default one. */
export const pictureSrc = (stored: string | undefined): string =>
  stored || defaultAvatar;

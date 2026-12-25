import { randomInt } from "node:crypto";

// Upper-case letters and digits without the ones a reader confuses: 0 and O, 1, I and L.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const LENGTH = 6;

/** A code as a player may type it, in either case. */
export const ROOM_CODE_PATTERN = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`, "i");

/** The short code a player types to find a lobby. */
export const newRoomCode = () =>
  Array.from(
    { length: LENGTH },
    () => ALPHABET[randomInt(ALPHABET.length)]
  ).join("");

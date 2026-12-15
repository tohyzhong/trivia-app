import bcrypt from "bcryptjs";
import { costFrom } from "../config.js";

/**
 * The bcrypt cost every new password hash is made at: 12, or `BCRYPT_COST` when it is a whole number
 * from 4 to 15 (the test suite sets a low one, as hashing at 12 costs about a quarter second).
 */
export const BCRYPT_COST = costFrom(process.env.BCRYPT_COST);

// A hash of a password nobody has, so checking a login for an unknown user costs the same as for a known one.
// shortcut: cost 10, the cost of the hashes stored today; the timing gap flips as accounts are rehashed to 12, so move this to a cost-12 hash once most are.
const UNKNOWN_USER_HASH =
  "$2b$10$XvGkiKHhw.ZowmV.7MWWWOaUtbdURvFLpnSkKSgwzazE.u/nOlUOm";

export const hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_COST);

/** Longest password the sign-in route accepts; anything longer is not a password of ours. */
const MAX_PASSWORD_LENGTH = 128;

/** True when `plain` is the password `hash` was made from. A value that is not text never is. */
export const matchesPassword = async (plain, hash) =>
  typeof plain === "string" &&
  plain.length > 0 &&
  plain.length <= MAX_PASSWORD_LENGTH &&
  (await bcrypt.compare(plain, hash));

/** Spends the time of one password check for a login that has no account to check against. */
export const spendCheckTime = (plain) =>
  bcrypt.compare(plain, UNKNOWN_USER_HASH);

/** True when a stored hash was made at a lower cost than new hashes are. */
export const isOutdated = (hash) => bcrypt.getRounds(hash) < BCRYPT_COST;

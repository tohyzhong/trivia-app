/** Characters a password has at least. */
const MIN_LENGTH = 12;
/** UTF-8 bytes a password has at most: bcrypt silently ignores everything after them. */
const MAX_BYTES = 72;

/**
 * The one rule set for every new password: a length, no composition rules. Returns the message of
 * the first rule broken, or null. Characters are counted as code points, so an emoji is one.
 */
export function validatePassword(plain) {
  if (typeof plain !== "string" || [...plain].length < MIN_LENGTH)
    return `Password must be at least ${MIN_LENGTH} characters long.`;
  if (Buffer.byteLength(plain) > MAX_BYTES)
    return `Password must be at most ${MAX_BYTES} bytes long; accented letters and emoji take more than one byte each.`;
  return null;
}

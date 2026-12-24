/** The password limits the UI checks before anything is sent. */
export const PASSWORD_TOO_LONG =
  "That password is too long — try a shorter one.";

// UTF-8 bytes: bcrypt ignores everything past this.
const MAX_BYTES = 72;

export const isPasswordTooLong = (password: string) =>
  new TextEncoder().encode(password).length > MAX_BYTES;

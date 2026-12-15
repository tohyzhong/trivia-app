import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes
} from "node:crypto";
import { generateSecret, generateURI, verifySync } from "otplib";
import { signingSecrets } from "./session.js";

const ISSUER_NAME = "The Rizz Quiz";
const STEP_SECONDS = 30;
const RECOVERY_CODE_COUNT = 10;
// 32 symbols without i, l, o and u, so a code read from paper is not ambiguous; a byte masked to 5
// bits picks one without bias.
const RECOVERY_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const RECOVERY_LENGTH = 16;

// The key material a secret is encrypted under, newest first: MFA_KEY when set, then the session
// signing keys, so a rotation of JWT_SECRETS keeps older secrets readable. Read per use: dotenv
// runs after this module is imported (scripts and tests enter without `bootCheck.js`).
const keyMaterials = () =>
  [process.env.MFA_KEY?.trim(), ...signingSecrets()].filter(Boolean);

const derive = (material, label, length) =>
  Buffer.from(hkdfSync("sha256", material, "", label, length));

// The stored id of a key comes from its own derivation, never from its list position or its bytes.
const kidOf = (material) =>
  derive(material, "rizzquiz-mfa-kid", 6).toString("hex");
const cipherKey = (material) => derive(material, "rizzquiz-mfa-key", 32);

/** `kid.iv.tag.data` of a secret encrypted with AES-256-GCM under the newest key. */
export function encryptSecret(secret) {
  const [material] = keyMaterials();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(material), iv);
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [
    kidOf(material),
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url")
  ].join(".");
}

/** The secret behind a stored value; throws when no configured key matches its id or it was altered. */
export function decryptSecret(stored) {
  const [kid, iv, tag, data] = stored.split(".");
  const material = keyMaterials().find((candidate) => kidOf(candidate) === kid);
  if (!material) throw new Error("No configured key opens this secret");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    cipherKey(material),
    Buffer.from(iv, "base64url"),
    { authTagLength: 16 }
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final()
  ]).toString("utf8");
}

/** Whether a stored secret is under the newest key; one that is not gets re-encrypted before its key is retired. */
export const isCurrentKey = (stored) =>
  stored.split(".")[0] === kidOf(keyMaterials()[0]);

export const newSecret = () => generateSecret();

export const otpauthUri = (username, secret) =>
  generateURI({ issuer: ISSUER_NAME, label: username, secret });

/**
 * The time step `code` is the code of, within one step either side of `nowMs` (clock drift), or
 * null. The library throws on a malformed token, so the format is checked first.
 */
export function matchStep(secret, code, nowMs = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const result = verifySync({
    secret,
    token: code,
    epoch: Math.floor(nowMs / 1000),
    epochTolerance: STEP_SECONDS
  });
  return result.valid ? result.timeStep : null;
}

/** The SHA-256 of a recovery code as typed: case, dashes and spaces do not count. */
export const recoveryHash = (code) =>
  createHash("sha256")
    .update(code.toLowerCase().replace(/[\s-]/g, ""))
    .digest("hex");

const recoveryCode = () => {
  const symbols = Array.from(
    randomBytes(RECOVERY_LENGTH),
    (byte) => RECOVERY_ALPHABET[byte & 31]
  );
  return [0, 4, 8, 12].map((i) => symbols.slice(i, i + 4).join("")).join("-");
};

/** Ten new recovery codes to show once, and their hashes to store. */
export function newRecoveryCodes() {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, recoveryCode);
  return { codes, hashes: codes.map(recoveryHash) };
}

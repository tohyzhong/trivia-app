import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes
} from "node:crypto";
import { signingKeys } from "../config.js";

// Key material, newest first: COOKIE_ENCRYPTION_KEY when set, else the session
// signing keys, so a JWT_SECRETS rotation keeps older cookies readable. Read
// per use: dotenv runs after this module is imported.
const keyMaterials = () =>
  [
    process.env.COOKIE_ENCRYPTION_KEY?.trim(),
    ...signingKeys(process.env)
  ].filter(Boolean);

const derive = (material, label, length) =>
  Buffer.from(hkdfSync("sha256", material, "", label, length));

// The stored id of a key comes from its own derivation, never from its bytes.
const kidOf = (material) =>
  derive(material, "rizzquiz-cookie-kid", 6).toString("hex");
const cipherKey = (material) => derive(material, "rizzquiz-cookie-key", 32);

/** `kid.iv.tag.data` of `plain` encrypted with AES-256-GCM under the newest key. */
export function encryptCookieValue(plain) {
  const material = keyMaterials()[0];
  if (!material) throw new Error("No key available to encrypt a cookie");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(material), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    kidOf(material),
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url")
  ].join(".");
}

/** The plain value behind a sealed cookie, or null when malformed, tampered or under a dropped key. */
export function decryptCookieValue(sealed) {
  try {
    const [kid, iv, tag, data] = String(sealed).split(".");
    if (!kid || !iv || !tag || !data) return null;
    const material = keyMaterials().find(
      (candidate) => kidOf(candidate) === kid
    );
    if (!material) return null;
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
  } catch {
    return null;
  }
}

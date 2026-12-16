import "./helpers/testEnv.js";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  isCurrentKey,
  matchStep,
  newRecoveryCodes,
  recoveryHash
} from "../utils/mfaCrypto.js";

// Base32 of the ASCII key "12345678901234567890" that RFC 6238 appendix B uses.
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // gitleaks:allow (RFC 6238 test key)
const STEP_SECONDS = 30;
const sessionKey = process.env.JWT_SECRET;

afterEach(() => {
  process.env.JWT_SECRET = sessionKey;
  delete process.env.JWT_SECRETS;
  delete process.env.MFA_KEY;
});

describe("one-time codes", () => {
  // RFC 6238 appendix B (SHA-1): the 8-digit values end in the 6-digit codes below.
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"]
  ])("T=%i gives %s, step floor(T/30)", (seconds, code) => {
    expect(matchStep(RFC_SECRET, code, seconds * 1000)).toBe(
      Math.floor(seconds / STEP_SECONDS)
    );
  });

  it("accepts the step before and after the current one, no further", () => {
    // 287082 is the code of step 1 (T=59).
    expect(matchStep(RFC_SECRET, "287082", 59_000 + STEP_SECONDS * 1000)).toBe(
      1
    );
    expect(matchStep(RFC_SECRET, "287082", 59_000 - STEP_SECONDS * 1000)).toBe(
      1
    );
    expect(
      matchStep(RFC_SECRET, "287082", 59_000 + 2 * STEP_SECONDS * 1000)
    ).toBeNull();
  });

  it.each(["000000", "12345", "abcdef", "1234567", ""])(
    "refuses %j without throwing",
    (code) => {
      expect(matchStep(RFC_SECRET, code, 59_000)).toBeNull();
    }
  );
});

describe("secret storage", () => {
  it("round-trips a secret and uses a fresh IV each time", () => {
    const first = encryptSecret(RFC_SECRET);
    const second = encryptSecret(RFC_SECRET);

    expect(first).not.toContain(RFC_SECRET);
    expect(first).not.toBe(second);
    expect(decryptSecret(first)).toBe(RFC_SECRET);
    expect(decryptSecret(second)).toBe(RFC_SECRET);
  });

  it("still decrypts a secret stored under an older key after a rotation", () => {
    process.env.JWT_SECRET = "first-key-first-key-first-key-0123";
    process.env.JWT_SECRETS = "";
    const stored = encryptSecret(RFC_SECRET);
    expect(isCurrentKey(stored)).toBe(true);

    process.env.JWT_SECRETS =
      "second-key-second-key-second-key-45,first-key-first-key-first-key-0123";
    expect(decryptSecret(stored)).toBe(RFC_SECRET);
    expect(isCurrentKey(stored)).toBe(false);
    expect(isCurrentKey(encryptSecret(RFC_SECRET))).toBe(true);
    expect(encryptSecret(RFC_SECRET).split(".")[0]).not.toBe(
      stored.split(".")[0]
    );
  });

  it("refuses a secret whose key is no longer configured", () => {
    process.env.JWT_SECRETS = "only-key-only-key-only-key-only-key-01";
    const stored = encryptSecret(RFC_SECRET);

    process.env.JWT_SECRETS = "other-key-other-key-other-key-other-01";
    expect(() => decryptSecret(stored)).toThrow(
      "No configured key opens this secret"
    );
  });

  it("encrypts under MFA_KEY when set and still reads older secrets", () => {
    process.env.JWT_SECRETS = "session-key-session-key-session-key-01";
    const underSession = encryptSecret(RFC_SECRET);

    process.env.MFA_KEY = "dedicated-key-dedicated-key-dedicated-01";
    const underMfaKey = encryptSecret(RFC_SECRET);

    expect(underMfaKey.split(".")[0]).not.toBe(underSession.split(".")[0]);
    expect(decryptSecret(underMfaKey)).toBe(RFC_SECRET);
    expect(decryptSecret(underSession)).toBe(RFC_SECRET);
  });

  it("refuses a tampered ciphertext", () => {
    const [kid, iv, tag, data] = encryptSecret(RFC_SECRET).split(".");
    const flipped = `${data.slice(0, -2)}${data.endsWith("AA") ? "BB" : "AA"}`;

    expect(() => decryptSecret([kid, iv, tag, flipped].join("."))).toThrow();
  });
});

describe("recovery codes", () => {
  it("makes ten distinct codes of 16 characters in groups of four, stored only as hashes", () => {
    const { codes, hashes } = newRecoveryCodes();

    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes)
      expect(code).toMatch(
        /^[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}$/
      );
    expect(hashes).toEqual(codes.map(recoveryHash));
    for (const hash of hashes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes the code as typed, ignoring case, dashes and spaces", () => {
    const expected = createHash("sha256")
      .update("abcdefghjkmnpqrs")
      .digest("hex");

    expect(recoveryHash("abcd-efgh-jkmn-pqrs")).toBe(expected);
    expect(recoveryHash(" ABCD EFGH JKMN PQRS ")).toBe(expected);
  });
});

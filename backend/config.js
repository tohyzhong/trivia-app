import { z } from "zod";

/** The bcrypt cost a `BCRYPT_COST` value asks for: a whole number from 4 to 15, else 12. */
export function costFrom(value) {
  const cost = Number(value);
  return Number.isInteger(cost) && cost >= 4 && cost <= 15 ? cost : 12;
}

const MIN_SECRET_BYTES = 32;
const KNOWN_ENVIRONMENTS = ["development", "test", "e2e", "production"];
// Where a weak setting stops the server. Any other environment may be a deployed stage whose
// settings are not ours to change here, so it only warns, unless STRICT_CONFIG=1 asks for more.
const STRICT_ENVIRONMENTS = ["development", "test"];

const present = z.string().trim().min(1);

// An address a browser can be sent to; the allowed origin is derived from it.
const httpUrl = present.refine((value) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
});

const required = z.object({
  CONNECTION_STRING: present,
  PORT: present,
  FRONTEND_URL: httpUrl,
  EMAIL_USER: present,
  EMAIL_PASS: present,
  STRIPE_SECRET_KEY: present,
  STRIPE_WEBHOOK_SECRET: present,
  // Optional: the day of the first daily puzzle. Days compare as text, so it must be a real date.
  DAILY_EPOCH: z.iso.date().or(z.literal("")).optional()
});

/**
 * The keys sessions are signed with, newest first: the JWT_SECRETS list (entries trimmed, blanks
 * dropped), or JWT_SECRET exactly as written when the list is empty (a blank one is no key). The
 * boot check and the session code both read it here, so they cannot disagree.
 */
export function signingKeys(env) {
  const listed = (env.JWT_SECRETS ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
  if (listed.length) return listed;
  return (env.JWT_SECRET ?? "").trim() ? [env.JWT_SECRET] : [];
}

/**
 * What is wrong with the environment `env`: `missing` names the required variables that are absent,
 * blank or not valid, `weak` describes settings that work but should not. Neither carries a value.
 */
// Settings that run but are unsafe: each pair is [is it weak, what to say]. No message holds a value.
function weakSettings(env) {
  const production = env.NODE_ENV === "production";
  const short = (value) => Buffer.byteLength(value) < MIN_SECRET_BYTES;
  return [
    [
      signingKeys(env).some(short),
      `JWT_SECRET (or an entry of JWT_SECRETS) is under ${MIN_SECRET_BYTES} bytes`
    ],
    [
      Boolean(env.LINK_SECRET) && short(env.LINK_SECRET),
      `LINK_SECRET is under ${MIN_SECRET_BYTES} bytes`
    ],
    [
      Boolean(env.MFA_KEY) && short(env.MFA_KEY),
      `MFA_KEY is under ${MIN_SECRET_BYTES} bytes`
    ],
    [
      Boolean(env.COOKIE_ENCRYPTION_KEY) && short(env.COOKIE_ENCRYPTION_KEY),
      `COOKIE_ENCRYPTION_KEY is under ${MIN_SECRET_BYTES} bytes`
    ],
    [
      production && costFrom(env.BCRYPT_COST) < 12,
      "BCRYPT_COST lowers the password hash cost below 12"
    ],
    [
      production && Boolean(env.RATE_LIMIT_FACTOR),
      "RATE_LIMIT_FACTOR scales every rate limit and is for local runs only"
    ],
    [
      !KNOWN_ENVIRONMENTS.includes(env.NODE_ENV),
      `NODE_ENV is not one of ${KNOWN_ENVIRONMENTS.join(", ")}; it also names the database`
    ]
  ]
    .filter(([isWeak]) => isWeak)
    .map(([, message]) => message);
}

export function checkConfig(env) {
  const parsed = required.safeParse(env);
  const missing = parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((issue) => issue.path[0]))];
  if (!signingKeys(env).length) missing.push("JWT_SECRET");

  return { missing, weak: weakSettings(env) };
}

/**
 * Checks the environment at boot and ends the process when it cannot run: a missing required
 * variable always does; a weak setting does in development, test or with STRICT_CONFIG=1, and is a
 * warning elsewhere.
 */
export function enforceConfig(
  env = process.env,
  { exit = process.exit, log = console } = {}
) {
  const { missing, weak } = checkConfig(env);
  if (missing.length) {
    log.error(
      `Missing or invalid required environment variables: ${missing.join(", ")}`
    );
    return exit(1);
  }
  if (!weak.length) return;

  const strict =
    env.STRICT_CONFIG === "1" || STRICT_ENVIRONMENTS.includes(env.NODE_ENV);
  log[strict ? "error" : "warn"](`Weak configuration: ${weak.join("; ")}`);
  if (strict) exit(1);
}

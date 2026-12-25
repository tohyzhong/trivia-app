import { z } from "zod";
import { COSMETIC_KINDS } from "../game/cosmetics.js";
import { RULESETS } from "../game/rulesets.js";
import { SQUADS } from "../game/squads.js";
import { ROOM_CODE_PATTERN } from "../game/roomCode.js";
import { validatePassword } from "./passwordPolicy.js";
import { BLOCKED_MESSAGE, hasProfanity, isAllowed } from "./textSafety.js";
const CLASSIC_GAME_TYPES = ["solo-classic", "coop-classic", "versus-classic"];
const KNOWLEDGE_GAME_TYPES = [
  "solo-knowledge",
  "coop-knowledge",
  "versus-knowledge"
];
// Power-up name sent by clients -> counter field on Profile.powerups.
export const POWERUP_FIELDS = new Map([
  ["Hint Boost", "hintBoosts"],
  ["Add Time", "addTimes"],
  ["Double Points", "doublePoints"]
]);
const POWERUP_NAMES = [...POWERUP_FIELDS.keys()];
// Coins offered in the shop -> price in cents.
export const TOP_UP_PRICES = new Map([
  [100, 149],
  [500, 499],
  [1000, 799]
]);
// Every key of Object.prototype, "prototype", and the lobby chat sender.
const RESERVED_USERNAMES = new Set(
  [...Object.getOwnPropertyNames(Object.prototype), "prototype", "system"].map(
    (name) => name.toLowerCase()
  )
);
/** Escapes text so it matches itself literally inside a regular expression. */
export const escapeRegex = (text) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A text MongoDB can search for and store: it refuses a null character inside a pattern. */
export const noNul = (text) => !text.includes("\0");
// A category becomes a field name in a counter path, so one that would split the path or read as
// an operator cannot be stored as a statistic.
/** @param {unknown} name */
export const isPathSafe = (name) =>
  typeof name === "string" &&
  name !== "" &&
  !name.includes(".") &&
  !name.includes("\u0000") &&
  !name.startsWith("$");
/** Sends the 400 every invalid request gets: `message` for new clients, `errors[].msg` for existing ones. */
export function respondInvalid(res, error) {
  const errors = error.issues.map((issue) => ({ msg: issue.message }));
  return res.status(400).json({ message: errors[0].msg, errors });
}
/**
 * Express middleware that checks `req.body`, `req.params` and `req.query` against zod schemas and
 * answers 400 on the first part that fails. A passing body is replaced by the parsed value.
 */
export function validate({ body, params, query }) {
  const parts = Object.entries({ body, params, query }).filter(
    ([, schema]) => schema
  );
  return (req, res, next) => {
    for (const [part, schema] of parts) {
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) return respondInvalid(res, result.error);
      // req.query is a read-only getter in Express 5; only the body is replaced.
      if (part === "body") req.body = result.data;
    }
    next();
  };
}
// A field older clients still send that the server now takes from the session or the lobby.
export const ignoredLegacy = z.unknown().optional();
// A username that arrives in a body and becomes part of a MongoDB field path. Legacy accounts may
// predate the signup charset, so only the characters that break a path are refused.
const existingUsername = z
  .string()
  .min(1)
  .max(32)
  .refine(
    (value) => !/[.$]/.test(value) && !value.includes("\0"),
    "Invalid username."
  );
// A value that is not text gets the message of the first rule.
const passwordRules = z
  .string(validatePassword(""))
  .superRefine((value, ctx) => {
    const message = validatePassword(value);
    if (message) ctx.addIssue({ code: "custom", message });
  });
// HTML5 address grammar, plus a dot in the domain: "a@b" and "user@localhost" are refused.
// Addresses are stored trimmed and in lower case, so one inbox is one account.
const email = (message) =>
  z
    .string(message)
    .trim()
    .toLowerCase()
    .pipe(
      z
        .email({ pattern: z.regexes.html5Email, error: message })
        .max(254, message)
        .refine((value) => value.includes(".", value.indexOf("@")), message)
    );
const token = z.string().min(1).max(2048);
const filledText = (message, max) => z.string(message).min(1, message).max(max);
export const intBetween = (min, max, message) =>
  z.int(message).min(min, message).max(max, message);
// `?page` of a list, 1-based.
const pageNumber = z
  .string()
  .regex(/^[1-9]\d{0,5}$/, "Invalid page.")
  .optional();
const nameError = "Lobby name must be between 5 and 30 characters (inclusive).";
// The settings both lobby kinds have, with the texts the settings form shows.
const commonSettings = {
  name: z
    .string(nameError)
    .min(5, nameError)
    .max(30, nameError)
    .refine(isAllowed, BLOCKED_MESSAGE),
  numQuestions: intBetween(
    3,
    50,
    "Number of questions must be between 3 and 50 (inclusive)."
  ),
  timePerQuestion: intBetween(
    5,
    60,
    "Time per question must be between 5 and 60 (inclusive)."
  ),
  difficulty: intBetween(
    1,
    5,
    "Difficulty must be between 1 and 5 (inclusive)."
  ),
  publicVisible: z.boolean("Public visibility must be true or false."),
  // Absent means points.
  ruleset: z.enum(RULESETS, "Unknown scoring mode.").optional(),
  // A save without it keeps the stored value, so only false turns teams off.
  teams: z.boolean("Teams must be true or false.").optional(),
  // Read only when the ruleset is lives.
  lives: intBetween(
    1,
    5,
    "Lives must be between 1 and 5 (inclusive)."
  ).optional()
};
// Whether each name exists is checked against the question bank by the route.
const classicCategories = z
  .array(z.string("Unknown category selected."), "Unknown category selected.")
  .min(1, "At least one category must be selected.")
  .refine(
    (names) => names.length === 1 || !names.includes("Community"),
    "Community Mode cannot be selected with other modes."
  );
export const schemas = {
  classicLobbyCreate: z.strictObject({
    gameType: z.enum(CLASSIC_GAME_TYPES, "Invalid game type."),
    player: ignoredLegacy
  }),
  knowledgeLobbyCreate: z.strictObject({
    gameType: z.enum(KNOWLEDGE_GAME_TYPES, "Invalid game type."),
    player: ignoredLegacy
  }),
  approve: z.strictObject({
    usernameToApprove: existingUsername,
    gameType: ignoredLegacy
  }),
  roomCode: z.object({
    code: z.string().regex(ROOM_CODE_PATTERN, "Invalid room code.")
  }),
  kick: z.strictObject({
    usernameToKick: existingUsername,
    isRejection: z.boolean().optional()
  }),
  classicSettings: z.strictObject({
    gameSettings: z.strictObject({
      ...commonSettings,
      categories: classicCategories
    })
  }),
  knowledgeSettings: z.strictObject({
    gameSettings: z.strictObject({
      ...commonSettings,
      community: z.boolean("Community mode must be true or false.")
    })
  }),
  // A classic game takes the number of an option, a knowledge game the typed answer; the route
  // checks the kind against the lobby. `user` is what older clients still send.
  submit: z.strictObject({
    round: z.int("Invalid round.").min(1, "Invalid round.").optional(),
    option: z
      .union(
        [z.int().min(1).max(4), z.string().trim().min(1).max(100)],
        "Invalid answer."
      )
      .refine(
        (option) => typeof option !== "string" || isAllowed(option),
        BLOCKED_MESSAGE
      ),
    user: ignoredLegacy
  }),
  // A question to the judge or a guess at the hidden meme, in one round.
  twentyq: z.strictObject({
    round: z.int("Invalid round.").min(1, "Invalid round."),
    text: z
      .string("Text must be text.")
      .trim()
      .min(1, "Text cannot be empty.")
      .max(100, "Text must be at most 100 characters long.")
      .refine(isAllowed, BLOCKED_MESSAGE)
  }),
  // The round the client advances from; without it the lobby advances from the round it is in.
  advance: z.strictObject({
    round: z.int("Invalid round.").min(1, "Invalid round.").optional()
  }),
  // Locking in (or unlocking) the answer of one round.
  lock: z.strictObject({
    round: z.int("Invalid round.").min(1, "Invalid round."),
    locked: z.boolean("Invalid lock flag.")
  }),
  sessionPlayer: z.strictObject({ player: ignoredLegacy }),
  team: z.strictObject({ team: z.enum(SQUADS, "Unknown team.") }),
  chat: z.strictObject({
    message: z
      .string("Message must be text.")
      .trim()
      .min(1, "Message cannot be empty.")
      .max(300, "Message must be at most 300 characters long.")
      .refine(isAllowed, BLOCKED_MESSAGE),
    // Sent to the writer's team only.
    team: z.boolean("Team flag must be true or false.").optional(),
    player: ignoredLegacy
  }),
  powerup: z.strictObject({
    powerupName: z.enum(POWERUP_NAMES, "Invalid power-up.")
  }),
  buyCosmetic: z.strictObject({ id: z.string().max(40) }),
  equipCosmetic: z.strictObject({
    kind: z.enum(COSMETIC_KINDS),
    id: z.string().max(40).nullable()
  }),
  checkout: z.strictObject({
    amount: z.literal([...TOP_UP_PRICES.keys()], "Invalid top-up amount.")
  }),
  adminSearch: z.strictObject({
    searchQuery: z
      .string()
      .max(100)
      .refine(noNul, "Text cannot contain null characters."),
    page: pageNumber
  }),
  // A username is at most 32 characters, so a longer prefix can match nothing.
  profileSearch: z.strictObject({ query: z.string().max(32).optional() }),
  // The route checks the category against the question bank; here it only has to be a safe field name.
  leaderboardStats: z.strictObject({
    gameFormat: z.enum(["classic", "knowledge"], "Invalid game format."),
    mode: z.enum(["solo", "coop", "versus", "overall"], "Invalid mode."),
    category: z
      .string("Unknown category.")
      .min(1, "Unknown category.")
      .max(100, "Unknown category.")
      .refine(isPathSafe, "Unknown category."),
    // The stored statistic a board is ranked by; the route defaults it to the correct answers.
    sort: z
      .enum(["correct", "total", "wonMatches", "totalMatches", "score"])
      .optional()
  }),
  friendsList: z.strictObject({ mutual: z.boolean(), incoming: z.boolean() }),
  friendTarget: z.strictObject({ friendUsername: existingUsername }),
  // Query values arrive as text; the route reads them with Number() once they pass.
  publicLobbies: z.strictObject({
    page: z
      .string()
      .regex(/^[1-9]\d{0,5}$/)
      .optional(),
    limit: z
      .string()
      .regex(/^([1-9]\d?|100)$/)
      .optional()
  }),
  register: z.strictObject({
    email: email("Please provide a valid email address."),
    username: z
      .string("Username is required.")
      .min(1, "Username is required.")
      .refine(
        (value) => value.length >= 5 && value.length <= 16,
        "Username must be between 5 to 16 characters long"
      )
      .regex(
        /^[a-zA-Z0-9]+$/,
        "Username must only contain letters and numbers."
      )
      .refine(
        (value) => !RESERVED_USERNAMES.has(value.toLowerCase()),
        "Username is reserved."
      )
      // A username is shown to every player and cannot be masked, so any profanity is refused.
      .refine(
        (value) => !hasProfanity(value),
        "Username contains profanities."
      ),
    password: passwordRules
  }),
  login: z.strictObject({
    username: z.string().min(1).max(32),
    password: z.string().min(1).max(128)
  }),
  // One address per request: a list or object would reach the lookup as a MongoDB operator and mail many people.
  forgotPassword: z.strictObject({
    email: z.string().trim().min(1).max(254)
  }),
  sendVerification: z.strictObject({ username: z.string().min(1).max(32) }),
  resetPassword: z.strictObject({ token, password: passwordRules }),
  linkToken: z.strictObject({ token }),
  verifyAction: z.discriminatedUnion("action", [
    z.strictObject({
      action: z.literal("change-password"),
      token,
      newPassword: passwordRules
    }),
    z.strictObject({ action: z.literal("change-email"), token }),
    z.strictObject({ action: z.literal("delete-account"), token })
  ]),
  changeEmail: z.strictObject({
    username: existingUsername,
    newEmail: email("Invalid email format.")
  }),
  contact: z.strictObject({
    name: filledText("Name is required", 100),
    username: z.string().max(32).default(""),
    email: email("Invalid email format."),
    subject: filledText("Subject is required", 200),
    message: filledText("Message is required", 5000)
  })
};
// What the report forms offer; the report route counts reports per reason.
export const REPORT_REASONS = [
  "Inappropriate Username",
  "Cheating",
  "Harassment or Abusive Communications",
  "Spam"
];
// A player's report of another player, from a lobby or from a profile page.
export const reportSchema = z.strictObject({
  reported: existingUsername,
  source: z.enum(["lobby", "profile"], "Invalid report source."),
  lobbyId: z.string().max(64).nullish(),
  reasons: z
    .array(z.enum(REPORT_REASONS, "Invalid report reason."))
    .min(1, "Select at least one reason.")
    .max(REPORT_REASONS.length)
});
// Staff moderation bodies. `unban` is required: a missing flag must not read as "ban".
export const moderationSchemas = {
  ban: z.strictObject({
    bannedUser: existingUsername,
    reason: z.string().max(500),
    unban: z.boolean()
  }),
  updateRole: z.strictObject({
    role: z.enum(["user", "admin", "superadmin"], "Invalid role")
  })
};
// An https address without a login in it.
export function isHttpsUrl(value) {
  try {
    const { protocol, username, password } = new URL(value);
    return protocol === "https:" && !username && !password;
  } catch {
    return false;
  }
}
// The review queue's page; `reported=1` asks for the reported questions too, and `screened=1` for
// the submissions the screen rejected.
export const queuePage = z.strictObject({
  page: pageNumber,
  reported: z.literal("1", "Invalid reported filter.").optional(),
  screened: z.literal("1", "Invalid screened filter.").optional()
});

import { isDeepStrictEqual } from "node:util";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { stamp } from "./changeStamp.js";
import { PICTURE_PATH } from "./picturePath.js";
import { BLOCKED_MESSAGE, isAllowed } from "./textSafety.js";
import { intBetween, noNul, ignoredLegacy, validate } from "./validate.js";

// The duplicate check builds a pattern from a question's NFKC form, and MongoDB refuses patterns
// over 32764 bytes, so every text limit is measured on that form, not on what was typed.
const QUESTION_MAX = 300;
// A stored classic question starts with "[Contributed by <name>] ".
const CONTRIBUTOR_TAG_MAX = 50;
const NUL_MESSAGE = "Text cannot contain null characters.";

const withinAfterNfkc = (max) => (value) =>
  value.normalize("NFKC").length <= max;

const requiredText = (label, max) => {
  const tooLong = `${label} must be at most ${max} characters long.`;
  return z
    .string(`${label} is required.`)
    .trim()
    .min(1, `${label} is required.`)
    .max(max, tooLong)
    .refine(withinAfterNfkc(max), tooLong)
    .refine(noNul, NUL_MESSAGE);
};

const difficulty = intBetween(
  1,
  5,
  "Please enter a valid difficulty between 1 and 5 (inclusive)"
);

export const classicContent = (questionMax) => ({
  question: requiredText("Question", questionMax),
  options: z
    .array(requiredText("Option", 100), "A question needs 4 options.")
    .length(4, "A question needs 4 options."),
  correctOption: intBetween(
    1,
    4,
    "The correct option must be a whole number from 1 to 4."
  ),
  explanation: requiredText("Explanation", 500)
});

// Texts a player submits for review may not hold a slur or hate term; admins edit freely.
const allowed = (text) => text.refine(isAllowed, BLOCKED_MESSAGE);
const classicSubmission = (content) => ({
  ...content,
  question: allowed(content.question),
  options: content.options.refine(
    (options) => options.every(isAllowed),
    BLOCKED_MESSAGE
  ),
  explanation: allowed(content.explanation)
});

// Names that would address an object's prototype if a category were ever used as a key.
const RESERVED_CATEGORIES = new Set(["__proto__", "constructor", "prototype"]);

const isPlainCategory = (name) =>
  !name.includes(".") &&
  !name.startsWith("$") &&
  !RESERVED_CATEGORIES.has(name) &&
  [...name].every((char) => char.charCodeAt(0) > 31 && char !== "\x7f");

// A category an admin files a question under: any text that cannot act as a database field path.
export const categoryName = z
  .string("Category is required.")
  .trim()
  .min(1, "Category is required.")
  .max(40, "Category must be at most 40 characters long.")
  .refine(
    isPlainCategory,
    "Category contains a character or name that is not allowed."
  );

// Only the shape; the route checks that the picture is stored.
const picturePath = z
  .string("Upload a picture for this question.")
  .regex(PICTURE_PATH, "Upload a picture for this question.");

const RIGHTS_MESSAGE = "Confirm that you have the right to use this picture.";
const SOURCE_MESSAGE = "Enter a web link that starts with http:// or https://.";

// The source is shown to staff as a link: only a web address, and none that carries a sign-in.
function isWebLink(text) {
  if (!URL.canParse(text)) return false;
  const { protocol, username, password } = new URL(text);
  return ["http:", "https:"].includes(protocol) && !username && !password;
}

/** An uploader's claim of the right to use a question's picture. */
export const pictureRights = z.strictObject(
  {
    confirmed: z.literal(true, RIGHTS_MESSAGE),
    source: z
      .string(SOURCE_MESSAGE)
      .trim()
      .max(300, "The source link must be at most 300 characters long.")
      .refine(isWebLink, SOURCE_MESSAGE)
  },
  RIGHTS_MESSAGE
);

// Dashboard calls send the whole stored question back, so these bodies drop what they do not
// name (z.object) instead of refusing it; the route stores only the named fields.
export const questionSchemas = {
  params: z.strictObject({
    type: z.enum(["classic", "knowledge"], "Invalid question type."),
    questionId: z.string().refine(isValidObjectId, "Invalid question id.")
  }),
  // Players may only file a question under Community until a moderator picks its category.
  requestClassic: z.strictObject({
    ...classicSubmission(classicContent(QUESTION_MAX)),
    category: z.literal("Community", "Category must be Community."),
    difficulty,
    approved: ignoredLegacy,
    createdBy: ignoredLegacy
  }),
  requestKnowledge: z.strictObject({
    question: picturePath,
    answer: allowed(requiredText("Answer", 100)),
    difficulty,
    rights: pictureRights,
    createdBy: ignoredLegacy
  }),
  approve: {
    classic: z.object({ category: categoryName, difficulty, __v: stamp }),
    knowledge: z.object({ difficulty, __v: stamp })
  },
  update: {
    classic: z.object({
      ...classicContent(QUESTION_MAX + CONTRIBUTOR_TAG_MAX),
      category: categoryName,
      difficulty
    }),
    knowledge: z.object({
      question: picturePath,
      correctOption: requiredText("Answer", 100),
      difficulty
    })
  },
  reason: z.object({ reason: z.string().max(500).optional() })
};

/** Like `validate({ body })`, with the body schema picked by the route's `:type` parameter. */
export const validateBodyByType = (bodies) => (req, res, next) =>
  validate({ body: bodies[req.params.type] })(req, res, next);

/**
 * Checks an update body against the rules for a `type` question. A field that equals the stored
 * value is left alone: rows saved before today's rules must stay editable. Returns `{ data }`
 * with the changed fields, or `{ error }` for `respondInvalid`.
 */
export function checkUpdate(type, body, stored) {
  const data = {};
  const issues = [];
  for (const [key, schema] of Object.entries(
    questionSchemas.update[type].shape
  )) {
    if (isDeepStrictEqual(body[key], stored[key])) continue;
    const result = schema.safeParse(body[key]);
    if (result.success) data[key] = result.data;
    else issues.push(...result.error.issues);
  }
  return issues.length ? { error: { issues } } : { data };
}

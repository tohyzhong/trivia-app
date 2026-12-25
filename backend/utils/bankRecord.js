import { pathToFileURL } from "node:url";
import { z } from "zod";
import { categoryName, classicContent } from "./questionSchemas.js";
import { intBetween, isHttpsUrl } from "./validate.js";

// Pictographs, flags and keycaps; the copyright and trade mark signs belong to product names.
const EMOJI =
  /(?![©®™])\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;

// Texts that differ only in case or in how a character was typed are the same text to a player.
const repeats = (texts) =>
  new Set(texts.map((text) => text.normalize("NFKC").toLowerCase())).size <
  texts.length;

// The closing link: a label that does not start with a space, then its address to the end.
const SOURCE_LINK = /\[[^\]\s][^\]]*\]\((https:\/\/\S+)\)$/;

// An address may hold parentheses, as in ".../Faker_(gamer)", but only balanced ones.
function isBalancedAddress(address) {
  let open = 0;
  for (const char of address) {
    if (char === "(") open += 1;
    if (char === ")") open -= 1;
    if (open < 0) return false;
  }
  return open === 0 && isHttpsUrl(address);
}

function endsInSourceLink(text) {
  const link = SOURCE_LINK.exec(text);
  return link !== null && isBalancedAddress(link[1]);
}

// Control and format characters: line breaks, tabs, direction overrides, zero-width characters.
const HIDDEN = /[\p{Cc}\p{Cf}]/u;
const HIDDEN_MESSAGE = "Text cannot contain control or invisible characters.";
const isVisible = (text) => !HIDDEN.test(text);

const content = classicContent(140);

// A field the schema does not name, such as the `fact` row of the research data, is not kept.
const bankRecord = z.object({
  ...content,
  question: content.question
    .refine(isVisible, HIDDEN_MESSAGE)
    .refine(
      (question) => !EMOJI.test(question),
      "Question cannot contain emoji."
    ),
  options: content.options
    .refine((options) => options.every(isVisible), HIDDEN_MESSAGE)
    .refine((options) => !repeats(options), "The 4 options must be different."),
  explanation: content.explanation
    // an explanation may run over several lines
    .refine((text) => isVisible(text.replaceAll("\n", "")), HIDDEN_MESSAGE)
    .refine(
      endsInSourceLink,
      "Explanation must end in a Markdown link to an https source."
    ),
  // A Community lobby draws unapproved player questions only, so a bank question filed there is
  // never drawn, and the lobby would list the name twice.
  category: categoryName
    .refine(isVisible, HIDDEN_MESSAGE)
    .refine(
      (name) => name.toLowerCase() !== "community",
      "The category Community is reserved for players' own questions."
    ),
  difficulty: intBetween(1, 3, "Difficulty must be 1, 2 or 3.")
});

/** The rules a question of a bank file has to meet: zod's `{ success, data, error }`. */
export const validateBankRecord = (record) => bankRecord.safeParse(record);

// From this size on, a file has to spread the correct answer over the four positions.
const SPREAD_FROM = 40;

function positionProblems(records) {
  const total = records.length;
  if (total < SPREAD_FROM) return [];
  return [1, 2, 3, 4]
    .filter((position) => {
      const count = records.filter((r) => r.correctOption === position).length;
      // Outside 20 to 30%, in whole numbers.
      return count * 5 < total || count * 10 > total * 3;
    })
    .map((position) => `correct option ${position} is not on 20 to 30%`);
}

const recordProblems = (error, i) =>
  error.issues.map(
    (issue) => `record ${i + 1}, ${issue.path.join(".")}: ${issue.message}`
  );

/**
 * Checks the parsed content of a bank file: `{ data }` with the records to store, or
 * `{ problems }`, one line each.
 */
export function validateBankFile(records) {
  if (!Array.isArray(records))
    return { problems: ["a bank file holds a list of questions"] };

  const results = records.map(validateBankRecord);
  const invalid = results.flatMap((result, i) =>
    result.success ? [] : recordProblems(result.error, i)
  );
  if (invalid.length) return { problems: invalid };

  const data = results.map((result) => result.data);
  const problems = positionProblems(data);
  if (repeats(data.map((r) => r.question)))
    problems.push("a question appears twice");
  return problems.length ? { problems } : { data };
}

/** The records of a bank file, ready to store; throws when any of them breaks a rule. */
export async function readBankFile(file) {
  // import() keeps what it loaded: a file changed and read again in one process gives the old content.
  const json = await import(pathToFileURL(file).href, {
    with: { type: "json" }
  });
  const { data, problems } = validateBankFile(json.default);
  if (problems)
    throw new Error(`${file} is not a valid bank:\n${problems.join("\n")}`);
  return data;
}

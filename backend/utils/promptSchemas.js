import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { CROWD_TIERS, matchAnswer, namesOf } from "../game/crowd.js";
import { noNul, queuePage } from "./validate.js";

// A question, name or alias is shown to every player, so no control character is stored.
const text = (label, max) =>
  z
    .string(`${label} is required.`)
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be at most ${max} characters long.`)
    .refine(
      (value) => !/\p{Cc}/u.test(value),
      `${label} cannot contain control characters.`
    );

const answerFields = {
  name: text("Name", 60),
  aliases: z
    .array(text("Alias", 60), "Aliases must be a list.")
    .max(5, "An answer takes at most 5 aliases.")
    .default([]),
  tier: z.enum(CROWD_TIERS, "Unknown tier.")
};

const objectId = z.string().refine(isValidObjectId, "Invalid id.");

// The model's rule, checked here so that it is refused as a 400.
const noSharedName = (answers) =>
  answers.every((answer, i) => {
    const later = { answers: answers.slice(i + 1) };
    return namesOf(answer).every((name) => !matchAnswer(later, name));
  });

const COUNT_MESSAGE = "A prompt has 3 to 40 answers.";
const content = (answer) => ({
  question: text("Question", 140),
  answers: z
    .array(answer, COUNT_MESSAGE)
    .min(3, COUNT_MESSAGE)
    .max(40, COUNT_MESSAGE)
    .refine(noSharedName, "Two answers cannot share a name or alias.")
});

// A queue row is named by its stored text, so it is not trimmed; one character may be two units.
const norm = z
  .string("A suggestion is 1 to 60 characters.")
  .refine(
    (value) => value !== "" && [...value].length <= 60 && noNul(value),
    "A suggestion is 1 to 60 characters."
  );

export const promptSchemas = {
  list: queuePage.pick({ page: true }).extend({
    q: z.string().max(140).refine(noNul).optional()
  }),
  create: z.strictObject(content(z.strictObject(answerFields))),
  params: z.strictObject({ id: objectId }),
  // An answer sent with its `_id` stays the same answer, so its counts stay with it. `version` is
  // the stamp the editor read: a newer one means the prompt changed under it.
  update: z.strictObject({
    ...content(z.strictObject({ _id: objectId.optional(), ...answerFields })),
    approved: z.boolean("Approved must be true or false."),
    version: z
      .number("The prompt's version is required.")
      .int()
      .min(0, "The prompt's version is required.")
  }),
  remove: z.strictObject({
    version: z
      .number("The prompt's version is required.")
      .int()
      .min(0, "The prompt's version is required.")
  }),
  resolve: z.discriminatedUnion(
    "action",
    [
      z.strictObject({
        action: z.literal("add"),
        norm,
        name: answerFields.name,
        tier: answerFields.tier
      }),
      z.strictObject({ action: z.literal("dismiss"), norm })
    ],
    "Unknown action."
  )
};

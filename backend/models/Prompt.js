import mongoose from "mongoose";
import { CROWD_TIERS, namesOf } from "../game/crowd.js";
import { answersMatch } from "../game/rules.js";

const MAX_NAME_CHARS = 60;
const MAX_ALIASES = 5;

const name = {
  type: String,
  required: true,
  trim: true,
  maxlength: MAX_NAME_CHARS
};

const answerSchema = new mongoose.Schema({
  name,
  aliases: {
    type: [name],
    validate: (aliases) => aliases.length <= MAX_ALIASES
  },
  tier: { type: String, required: true, enum: CROWD_TIERS }
});

const sharesName = (a, b) =>
  namesOf(a).some((x) => namesOf(b).some((y) => answersMatch(x, y)));

/**
 * An open prompt with the answers it accepts. The text is called `question`, as in the question
 * banks, so a round shows it like any question. Optimistic concurrency: a save carries the `__v`
 * it read, so a write against a prompt that changed since is lost and refused, never applied.
 */
const promptSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true, maxlength: 140 },
    answers: {
      type: [answerSchema],
      validate: [
        {
          validator: (answers) => answers.length >= 3 && answers.length <= 40,
          message: "A prompt has 3 to 40 answers."
        },
        {
          validator: (answers) =>
            answers.every((a, i) =>
              answers.slice(i + 1).every((b) => !sharesName(a, b))
            ),
          message: "Two answers cannot share a name or alias."
        }
      ]
    },
    approved: { type: Boolean, default: false },
    retired: { type: Boolean, default: false },
    createdBy: { type: String }
  },
  { optimisticConcurrency: true }
);

export default mongoose.model("Prompt", promptSchema);

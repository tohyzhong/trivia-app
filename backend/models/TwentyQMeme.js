import mongoose from "mongoose";

/** The sizes of a meme: the judge reads the description as the truth about it. */
export const LIMITS = {
  name: 60,
  alias: 60,
  aliases: 10,
  description: { min: 50, max: 1500 }
};

/**
 * A meme that Meme 20 Questions can hide. Only staff read or write it: the description is what the
 * judge answers questions from and is never sent to a player.
 */
const twentyQMemeSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: LIMITS.name },
  // The name, then each alias, as a typed guess is compared with them.
  keys: { type: [String], required: true },
  aliases: {
    type: [{ type: String, maxlength: LIMITS.alias }],
    default: [],
    validate: [
      (aliases) => aliases.length <= LIMITS.aliases,
      "A meme has too many aliases."
    ]
  },
  description: {
    type: String,
    required: true,
    minlength: LIMITS.description.min,
    maxlength: LIMITS.description.max
  },
  // Only an approved meme is drawn into a match.
  approved: { type: Boolean, default: true },
  createdBy: { type: String }
});

// The comparison keys are the server's own and leave in no reply.
twentyQMemeSchema.set("toJSON", {
  transform: (_doc, sent) => {
    delete sent.keys;
    return sent;
  }
});

// No two memes answer to one guess, two writes at once included.
twentyQMemeSchema.index({ keys: 1 }, { unique: true });

// A write that does not go through `save` is held to the same limits.
twentyQMemeSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate"],
  function checkLimits() {
    this.setOptions({ runValidators: true });
  }
);

export default mongoose.model("TwentyQMeme", twentyQMemeSchema);

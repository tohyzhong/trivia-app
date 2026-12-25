/**
 * Adds what both question banks share for moderation and player submissions to `schema`: the
 * retired mark, the report count, the submission digest and waiting slot, and the indexes that
 * enforce them.
 */
export function addModerationFields(schema) {
  schema.add({
    // Set when a moderator deletes a question that a match still uses; the purge removes it later.
    retired: { type: Boolean },
    // Players' reports since an admin last kept the question; absent when there are none.
    reportCount: { type: Number },
    // Set on a player's submission: a digest of who sent which text, and which of the player's
    // waiting slots it holds. Older questions have neither.
    submissionKey: { type: String },
    submissionSlot: { type: Number }
  });

  // Counting a player's waiting questions.
  schema.index({ createdBy: 1, approved: 1 });
  // One submission per player and text, and at most one question per waiting slot of a player: the
  // database refuses the second of two parallel submissions. Questions without the fields are not
  // indexed, and a slot is released when the question is approved.
  schema.index(
    { submissionKey: 1 },
    {
      unique: true,
      partialFilterExpression: { submissionKey: { $type: "string" } }
    }
  );
  schema.index(
    { createdBy: 1, submissionSlot: 1 },
    {
      unique: true,
      partialFilterExpression: {
        approved: false,
        submissionSlot: { $type: "number" }
      }
    }
  );
}

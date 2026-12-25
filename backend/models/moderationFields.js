/**
 * Adds what both question banks share for moderation and player submissions to `schema`: the
 * retired mark, the report count, the submission digest and waiting slot, the screen's verdict,
 * and the indexes that enforce them.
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
    submissionSlot: { type: Number },
    // What the judging service said of a player's submission (`quality` is 1 to 5, and may be a
    // fraction); absent when it was not asked or gave no verdict. `reason` is set only when the
    // service gave no verdict because of the submitter's own allowance, so the queue says the
    // screen never read the words.
    screen: {
      verdict: { type: String, enum: ["ok", "hold", "reject"] },
      quality: { type: Number },
      reason: { type: String },
      at: { type: Date }
    }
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

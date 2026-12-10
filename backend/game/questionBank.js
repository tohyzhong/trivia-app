/**
 * The one rule for a question a player may be shown: not rejected (`approved: false`) and not
 * retired. Questions stored before moderation have no `approved` field and count as approved.
 */
export const PLAYABLE = { approved: { $ne: false }, retired: { $ne: true } };

// A question's change stamp is Mongoose's `__v`. Every write that changes what a moderator reads
// or edits moves it on, in the same write. Play figures and report counts leave it alone, so a
// question stays editable while it is being played.
import { z } from "zod";

export const BUMP = { __v: 1 };

export const STALE_COPY =
  "This question was changed since you opened it. Reload it and try again.";

const INVALID = "Invalid question version.";

/** The stamp a save or an approval may carry. One without it is not checked. */
export const stamp = z.int(INVALID).min(0, INVALID).optional();

/** A body with a stamp among its other fields. */
export const stamped = z.looseObject({ __v: stamp });

/** Whether a copy with `stamp` is older than the stored question; none is stored as 0. */
export const isStale = (stamp, stored) =>
  stamp !== undefined && stamp !== (stored.__v ?? 0);

/** Matches a question only while it holds `stamp`, so the check and the write are one. */
export const atStamp = (stamp) =>
  stamp === undefined ? {} : { __v: stamp === 0 ? { $in: [0, null] } : stamp };

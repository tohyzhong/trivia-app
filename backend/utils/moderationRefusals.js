import { STALE_COPY } from "./changeStamp.js";

// A moderation that matched nothing: 404 when the question is gone (a retired one is deleted as far
// as moderators are concerned), 409 when it was moderated already.
export async function refuseUnmatched(res, Model, _id) {
  if (await Model.exists({ _id, retired: { $ne: true } }))
    return res
      .status(409)
      .json({ message: "This question was already moderated." });
  return res.status(404).json({ message: "Question not found." });
}

// A save that cannot be written: the question is gone, or it changed since the copy was read. The
// 409 carries the question as it is stored, for the dashboard to show in place of that copy.
export async function refuseSave(res, Model, live) {
  const question = await Model.findOne(live).lean();
  if (!question)
    return res.status(404).json({ message: "Question not found." });
  res.status(409).json({ message: STALE_COPY, question });
}

// A question still waiting was changed since its row was read; any other was moderated or is gone.
export async function refuseApproval(res, Model, _id) {
  const waiting = { _id, approved: false, retired: { $ne: true } };
  return (await Model.exists(waiting))
    ? refuseSave(res, Model, waiting)
    : refuseUnmatched(res, Model, _id);
}

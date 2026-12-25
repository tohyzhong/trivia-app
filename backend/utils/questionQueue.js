import { createHash } from "node:crypto";
import { PLAYABLE } from "../game/questionBank.js";
import QuestionReport from "../models/QuestionReport.js";
import { isDuplicateKey } from "./http.js";
import { escapeRegex } from "./validate.js";

const QUEUE_PAGE_SIZE = 50;
// An approved question is listed as reported from this many reports, so one player alone cannot
// put it there.
const REPORTS_TO_LIST = 2;
// Questions a player may have waiting for review at once.
const MAX_PENDING_PER_PLAYER = 20;

// Adds to each question why players reported it since an admin last decided on it.
async function withReportReasons(questions) {
  const counts = await QuestionReport.aggregate([
    {
      $match: {
        questionId: { $in: questions.map((q) => q._id) },
        settled: { $ne: true }
      }
    },
    {
      $group: {
        _id: { questionId: "$questionId", reason: "$reason" },
        count: { $sum: 1 }
      }
    },
    { $sort: { count: -1, "_id.reason": 1 } }
  ]);
  return questions.map((q) => ({
    ...q,
    reportReasons: counts
      .filter(({ _id }) => _id.questionId.equals(q._id))
      .map(({ _id, count }) => ({ reason: _id.reason, count }))
  }));
}

// A waiting submission the screen rejected. An approved one is an admin's decision and stays listed.
const REJECTED_BY_SCREEN = { approved: false, "screen.verdict": "reject" };

/**
 * One page of the unapproved questions, oldest first, each marked with `type`, with the page
 * number and the counts. With `reported=1` it also lists the reported approved questions, puts the
 * most reported first and adds each question's report reasons. What the screen rejected is left
 * out of the page and the counts unless `screened=1` asks for it.
 */
export async function queuePageOf(Model, query, type) {
  const page = Number(query.page ?? 1);
  const reported = query.reported === "1";
  const waiting = { approved: false };
  // A retired question is deleted as far as moderators are concerned.
  const filter = {
    ...(reported
      ? { $or: [waiting, { reportCount: { $gte: REPORTS_TO_LIST } }] }
      : waiting),
    retired: { $ne: true },
    ...(query.screened !== "1" && { $nor: [REJECTED_BY_SCREEN] })
  };
  const [questions, total] = await Promise.all([
    Model.find(filter)
      .sort(reported ? { reportCount: -1, _id: 1 } : { _id: 1 })
      .skip((page - 1) * QUEUE_PAGE_SIZE)
      .limit(QUEUE_PAGE_SIZE)
      .lean(),
    Model.countDocuments(filter)
  ]);
  const listed = reported ? await withReportReasons(questions) : questions;
  return {
    questions: listed.map((q) => ({ ...q, type })),
    page,
    pages: Math.ceil(total / QUEUE_PAGE_SIZE),
    total
  };
}

/**
 * One page of the playable questions whose `fields` contain `searchQuery` as plain text, oldest
 * first.
 */
export function searchPageOf(Model, fields, { searchQuery, page = "1" }) {
  const contains = { $regex: escapeRegex(searchQuery), $options: "i" };
  return Model.find({
    ...PLAYABLE,
    $or: fields.map((field) => ({ [field]: contains }))
  })
    .sort({ _id: 1 })
    .skip((Number(page) - 1) * QUEUE_PAGE_SIZE)
    .limit(QUEUE_PAGE_SIZE)
    .lean();
}

// Case folded, compatibility characters (such as a non-breaking space) mapped to their plain form,
// and every run of spacing reduced to one space.
const normalised = (text) =>
  String(text).normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

// What a regular expression engine without Unicode classes reads as a gap between words.
const GAP = String.raw`[\s\x{00a0}\x{1680}\x{2000}-\x{200a}\x{2028}\x{2029}\x{202f}\x{205f}\x{3000}\x{feff}]+`;

// Matches the stored text of a question with the same words: a stored classic text carries a
// "[Contributed by name]" tag, and may be spaced or cased differently.
const sameWords = (text) => {
  const words = String(text)
    .normalize("NFKC")
    .trim()
    .split(/\s+/)
    .map(escapeRegex)
    .join(GAP);
  return {
    $regex: String.raw`^(\[Contributed by [^\]]*\]${GAP})?${words}$`,
    $options: "i"
  };
};

const submissionKeyOf = (createdBy, text) =>
  createHash("sha256")
    .update(`${createdBy}\n${normalised(text)}`)
    .digest("hex");

const refuse = (res, status, message) => {
  res.status(status).json({ message });
  return false;
};

/**
 * Stores a player's new question, or answers 429 (too many waiting) or 409 (the same text was
 * already submitted by them, or is approved) and returns false. `text` is the question as typed.
 * Parallel submissions are settled by the database: a unique key per player and text, and a unique
 * waiting slot per player (see the question models), so neither cap nor repeat check can be raced.
 * A waiting question from before the slots existed counts towards the cap only when it is checked,
 * not afterwards.
 */
export async function saveSubmission(res, doc, text) {
  const Model = doc.constructor;
  const { createdBy } = doc;
  const waiting = { createdBy, approved: false };
  const tooMany = () =>
    refuse(res, 429, "You have too many questions waiting for review.");
  const repeated = () =>
    refuse(res, 409, "This question was already submitted.");

  if ((await Model.countDocuments(waiting)) >= MAX_PENDING_PER_PLAYER)
    return tooMany();
  if (
    await Model.exists({
      question: sameWords(text),
      $or: [{ approved: { $ne: false } }, { createdBy }]
    })
  )
    return repeated();

  doc.submissionKey = submissionKeyOf(createdBy, text);
  const taken = new Set(await Model.distinct("submissionSlot", waiting));
  for (let slot = 0; slot < MAX_PENDING_PER_PLAYER; slot++) {
    if (taken.has(slot)) continue;
    doc.submissionSlot = slot;
    try {
      await doc.save();
      return true;
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
      if (err.keyPattern?.submissionKey) return repeated();
      // Another submission took this slot first: try the next one.
    }
  }
  return tooMany();
}

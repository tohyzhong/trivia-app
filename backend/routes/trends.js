// The trend suggestions on the staff dashboard. Deciding one only marks it: no route creates a question.
import express from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { staff } from "./authMiddleware.js";
import AnswerName from "../models/AnswerName.js";
import TrendSuggestion from "../models/TrendSuggestion.js";
import { audited } from "../utils/audit.js";
import { isTrendIntakeOn } from "../utils/trendFetch.js";
import { validate } from "../utils/validate.js";

const router = express.Router();

const PAGE_SIZE = 50;

const listQuery = z.strictObject({
  // 0 to 100
  page: z
    .string()
    .regex(/^([1-9]?\d|100)$/, "Invalid page.")
    .optional(),
  showKnown: z.enum(["true", "false"], "Invalid filter.").optional()
});
const idGuards = [
  staff,
  validate({
    params: z.strictObject({
      id: z.string().refine(isValidObjectId, "Invalid suggestion id.")
    }),
    body: z.strictObject({})
  })
];

// The undecided rows of the latest ranking only: an older row's rank is out of date.
async function latestRanking() {
  const newest = await TrendSuggestion.findOne()
    .sort({ lastSeenAt: -1 })
    .lean();
  return TrendSuggestion.find({
    lastSeenAt: newest?.lastSeenAt,
    status: "new"
  })
    .sort({ rank: 1 })
    .lean();
}

// The names among `rows` that a live knowledge question already has as its answer.
async function knownNorms(rows) {
  const norms = await AnswerName.find({
    norm: { $in: rows.map((row) => row.norm) },
    count: { $gt: 0 }
  }).distinct("norm");
  return new Set(norms);
}

router.get("/", staff, validate({ query: listQuery }), async (req, res) => {
  const start = Number(req.query.page ?? 0) * PAGE_SIZE;
  const rows = await latestRanking();
  const known = await knownNorms(rows);
  // Filtered before paging, so a page is full and `hasMore` counts only what can be shown.
  const shown = rows
    .map(({ _id, name, rank, status, norm, firstSeenAt }) => ({
      _id,
      name,
      rank,
      status,
      known: known.has(norm),
      firstSeenAt
    }))
    .filter((row) => req.query.showKnown === "true" || !row.known);
  res.json({
    trends: shown.slice(start, start + PAGE_SIZE),
    hasMore: shown.length > start + PAGE_SIZE,
    enabled: isTrendIntakeOn()
  });
});

/** The handler that moves a new suggestion to `status`; one already decided stays as it is. */
const decide = (status, action) => async (req, res) => {
  const { id } = req.params;
  const decided = await audited(req, async (session, record) => {
    const { modifiedCount } = await TrendSuggestion.updateOne(
      { _id: id, status: "new" },
      { $set: { status } },
      { session }
    );
    if (modifiedCount) await record({ action, target: id });
    return modifiedCount > 0;
  });
  if (decided) return res.json({ message: "Suggestion updated." });
  return (await TrendSuggestion.exists({ _id: id }))
    ? res.status(409).json({ message: "That suggestion was already decided." })
    : res.status(404).json({ message: "Suggestion not found." });
};

router.post("/:id/dismiss", idGuards, decide("dismissed", "trend_dismiss"));
router.post("/:id/used", idGuards, decide("used", "trend_used"));

export default router;

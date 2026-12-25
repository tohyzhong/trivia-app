import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { MODELS } from "../game/questionBank.js";
import QuestionReport, { settleReports } from "../models/QuestionReport.js";
import { audited } from "../utils/audit.js";
import { isDuplicateKey } from "../utils/http.js";
import { questionSchemas } from "../utils/questionSchemas.js";
import { validate } from "../utils/validate.js";
import { requireVerifiedPlayer, staff } from "./authMiddleware.js";

const router = express.Router();

const REASONS = ["Wrong answer", "Unclear", "Picture broken", "Not suitable"];

const reportBody = z.strictObject({
  questionId: questionSchemas.params.shape.questionId,
  reason: z.enum(REASONS, "Invalid report reason.")
});

// The bank that holds a live question with this id; a report does not say which.
async function bankOf(_id) {
  for (const Model of Object.values(MODELS))
    if (await Model.exists({ _id, retired: { $ne: true } })) return Model;
  return null;
}

// Stores the report and adds it to the question's count, or neither. A repeat changes nothing.
async function countReport(Model, report) {
  try {
    await mongoose.connection.transaction(async (session) => {
      await QuestionReport.create([report], { session });
      await Model.updateOne(
        { _id: report.questionId },
        { $inc: { reportCount: 1 } },
        { session }
      );
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
}

router.post(
  "/",
  requireVerifiedPlayer,
  validate({ body: reportBody }),
  async (req, res) => {
    const Model = await bankOf(req.body.questionId);
    if (!Model) return res.status(404).json({ message: "Question not found." });
    await countReport(Model, { ...req.body, reporter: req.user.username });
    res.json({ message: "Thanks for the report." });
  }
);

// An admin's decision to keep a reported question; removing it is the question routes' job.
router.put(
  "/keep-:type/:questionId",
  [staff, validate({ params: questionSchemas.params })],
  async (req, res) => {
    const { type, questionId } = req.params;
    const kept = await audited(req, async (txn, record) => {
      const stored = await MODELS[type]
        .findOneAndUpdate(
          {
            _id: questionId,
            reportCount: { $gt: 0 },
            retired: { $ne: true }
          },
          // Unset rather than 0: the review queue sorts a missing count and 0 differently.
          { $unset: { reportCount: "" } },
          { session: txn }
        )
        .lean();
      if (stored) {
        await settleReports(questionId, txn);
        await record({
          action: "question_keep",
          target: `${type}:${questionId}`
        });
      }
      return stored;
    });
    if (!kept)
      return res.status(404).json({ message: "Reported question not found." });
    res.json({ message: "Question kept." });
  }
);

export default router;

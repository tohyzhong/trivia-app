import express from "express";
import { audited } from "../utils/audit.js";
import { mailer } from "../utils/mail.js";
import {
  questionApproved,
  questionDeleted,
  questionEdited,
  questionRejected
} from "../utils/questionMailTemplates.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { settleReports } from "../models/QuestionReport.js";
import { adjustAnswerName } from "../models/AnswerName.js";
import {
  isQuestionPicture,
  mailAttachments,
  removeUnshown
} from "../utils/pictures.js";
import { hashOf } from "../utils/picturePath.js";
import {
  MODELS,
  UNFINISHED_REMOVAL,
  isPlayable,
  removeQuestion
} from "../game/questionBank.js";
import User from "../models/User.js";
import { requireVerifiedPlayer, staff } from "./authMiddleware.js";
import {
  queuePage,
  respondInvalid,
  schemas,
  validate
} from "../utils/validate.js";
import {
  checkUpdate,
  questionSchemas,
  validateBodyByType
} from "../utils/questionSchemas.js";
import {
  queuePageOf,
  saveSubmission,
  searchPageOf
} from "../utils/questionQueue.js";

const router = express.Router();

// Mails the contributor of `question`; true when there is nobody to tell or the mail went out.
const notify = async (user, question, build) =>
  user
    ? mailer.sendMail({
        to: user.email,
        optional: true,
        attachments: await mailAttachments(
          question.question,
          question.takenDown
        ),
        ...build(user.username)
      })
    : true;

const contributorOf = (question) =>
  question.createdBy
    ? User.findOne({ username: question.createdBy }).lean()
    : null;

// Mails the contributor of a stored question and answers 200 with the outcome. The write is
// done, so a failed lookup or mail only turns `mailSent` false.
const respondModerated = async (res, question, message, build) => {
  let mailSent = false;
  try {
    mailSent = await notify(await contributorOf(question), question, build);
  } catch (error) {
    console.error("Error mailing the contributor of a question:", error);
  }
  res.status(200).json({ message, mailSent });
};

const refuseMissingPicture = (res) =>
  respondInvalid(res, {
    issues: [{ message: "Upload a picture for this question." }]
  });

// Whether a waiting knowledge question names an uploaded picture it may not show. An outside
// address stored under an earlier rule passes: approving changes no picture.
async function lacksPicture(type, _id) {
  if (type !== "knowledge") return false;
  const waiting = await KnowledgeQuestion.findOne(
    { _id, approved: false, retired: { $ne: true } },
    "question"
  ).lean();
  return (
    Boolean(hashOf(waiting?.question)) &&
    !(await isQuestionPicture(waiting.question))
  );
}

// Keeps the searchable answer names in step with the live knowledge questions: `moves` lists
// `[answer, delta]`. The names are derived data, so a failure here must not undo or fail a
// moderation that is already stored; a rebuild of the names repairs them.
async function keepAnswerNames(type, moves) {
  if (type !== "knowledge") return;
  try {
    for (const [answer, delta] of moves) await adjustAnswerName(answer, delta);
  } catch (error) {
    console.error("Error updating the answer names:", error);
  }
}

// A moderation that matched nothing: 404 when the question is gone (a retired one is deleted as far
// as moderators are concerned), 409 when it was moderated already.
async function refuseUnmatched(res, Model, _id) {
  if (await Model.exists({ _id, retired: { $ne: true } }))
    return res
      .status(409)
      .json({ message: "This question was already moderated." });
  return res.status(404).json({ message: "Question not found." });
}

// The audit row of a removal, committed by `removeQuestion` with the retirement of the question.
const removalRow = (req, action) => ({
  action,
  target: `${req.params.type}:${req.params.questionId}`,
  detail: req.body.reason
});

const typeGuard = validate({
  params: questionSchemas.params.pick({ type: true })
});
const searchGuards = [
  staff,
  typeGuard,
  validate({ query: schemas.adminSearch })
];
const queueGuards = [staff, typeGuard, validate({ query: queuePage })];
const idGuards = [staff, validate({ params: questionSchemas.params })];
const approveGuards = [
  ...idGuards,
  validateBodyByType(questionSchemas.approve)
];
const reasonGuards = [...idGuards, validate({ body: questionSchemas.reason })];

router.get("/fetch-:type", queueGuards, async (req, res) => {
  const { type } = req.params;
  try {
    const [queue, categories] = await Promise.all([
      queuePageOf(MODELS[type], req.query, type),
      // Only classic questions have categories to filter by.
      type === "classic" && ClassicQuestion.distinct("category")
    ]);
    res.status(200).json(type === "classic" ? { ...queue, categories } : queue);
  } catch (error) {
    console.error("Error fetching initial questions and categories:", error);
    res.status(500).send("An error occurred while fetching questions.");
  }
});

const SEARCH_FIELDS = {
  classic: ["question", "options", "createdBy"],
  knowledge: ["correctOption", "createdBy"]
};

router.get("/search-:type", searchGuards, async (req, res) => {
  const { type } = req.params;
  const found = await searchPageOf(
    MODELS[type],
    SEARCH_FIELDS[type],
    req.query
  );
  res.json(found.map((q) => ({ ...q, type })));
});

router.put("/approve-:type/:questionId", approveGuards, async (req, res) => {
  const { type, questionId } = req.params;
  const Model = MODELS[type];
  if (await lacksPicture(type, questionId)) return refuseMissingPicture(res);

  // Only a waiting question matches, so two approvals cannot both win and mail.
  const approved = await audited(req, async (txn, record) => {
    const stored = await Model.findOneAndUpdate(
      { _id: questionId, approved: false, retired: { $ne: true } },
      {
        $set: { ...req.body, approved: true, approvedBy: req.user.username },
        // Approval is a decision on the reports too: the question leaves the review queue.
        $unset: { reportCount: "" }
      },
      { returnDocument: "after", session: txn }
    ).lean();
    if (stored) {
      await settleReports(questionId, txn);
      await record({
        action: "question_approve",
        target: `${type}:${questionId}`
      });
    }
    return stored;
  });
  if (!approved) return refuseUnmatched(res, Model, questionId);
  await keepAnswerNames(type, [[approved.correctOption, 1]]);

  await respondModerated(
    res,
    approved,
    "Question approved successfully",
    (username) => questionApproved({ type, username, q: approved })
  );
});

router.delete("/reject-:type/:questionId", reasonGuards, async (req, res) => {
  const { type, questionId } = req.params;
  const Model = MODELS[type];

  const rejected = await removeQuestion(
    type,
    { _id: questionId, approved: false },
    req,
    removalRow(req, "question_reject")
  );
  if (!rejected) return refuseUnmatched(res, Model, questionId);
  if (rejected.unfinished)
    return res.status(500).json({ message: UNFINISHED_REMOVAL });

  await respondModerated(
    res,
    rejected,
    "Question rejected and deleted.",
    (username) =>
      questionRejected({
        type,
        username,
        q: rejected,
        reason: req.body.reason
      })
  );
});

router.delete("/delete-:type/:questionId", reasonGuards, async (req, res) => {
  const { type, questionId } = req.params;

  const deleted = await removeQuestion(
    type,
    { _id: questionId },
    req,
    removalRow(req, "question_delete")
  );
  if (!deleted) return res.status(404).json({ message: "Question not found." });
  if (isPlayable(deleted))
    await keepAnswerNames(type, [[deleted.correctOption, -1]]);
  if (deleted.unfinished)
    return res.status(500).json({ message: UNFINISHED_REMOVAL });

  await respondModerated(
    res,
    deleted,
    "Question deleted successfully.",
    (username) =>
      questionDeleted({ type, username, q: deleted, reason: req.body.reason })
  );
});

router.put("/update-:type/:questionId", idGuards, async (req, res) => {
  const { type, questionId } = req.params;
  const Model = MODELS[type];

  // A retired question is gone for moderators: a running game may still read it, nobody edits it.
  const live = { _id: questionId, retired: { $ne: true } };
  const stored = await Model.findOne(live).lean();
  if (!stored) return res.status(404).json({ message: "Question not found." });
  const { data, error } = checkUpdate(type, req.body ?? {}, stored);
  if (error) return respondInvalid(res, error);
  // `data` holds only changed fields, so a picture stored under an earlier rule stays editable.
  if (
    type === "knowledge" &&
    data.question !== undefined &&
    !(await isQuestionPicture(data.question))
  )
    return refuseMissingPicture(res);

  // The document as it was at the moment of the write, so the old answer is the one this write
  // replaced even when two edits or an approval land together.
  const before = await audited(req, async (txn, record) => {
    const replaced = await Model.findOneAndUpdate(
      live,
      { $set: data },
      { returnDocument: "before", session: txn }
    ).lean();
    // A replaced picture is taken down.
    if (replaced && type === "knowledge" && data.question !== undefined)
      await removeUnshown(replaced.question, txn);
    if (replaced)
      await record({
        action: "question_update",
        target: `${type}:${questionId}`,
        detail: `changed ${Object.keys(data).join(", ")}`
      });
    return replaced;
  });
  if (!before) return res.status(404).json({ message: "Question not found." });
  const updated = { ...before, ...data };
  if (isPlayable(before) && before.correctOption !== updated.correctOption)
    await keepAnswerNames(type, [
      [before.correctOption, -1],
      [updated.correctOption, 1]
    ]);

  await respondModerated(
    res,
    updated,
    "Question updated successfully",
    (username) => questionEdited({ type, username, q: updated })
  );
});

router.post(
  "/request",
  requireVerifiedPlayer,
  validate({ body: questionSchemas.requestClassic }),
  async (req, res) => {
    const {
      question,
      options,
      correctOption,
      explanation,
      category,
      difficulty
    } = req.body;
    // The contributor is the signed-in user; a name in the body is ignored.
    const createdBy = req.user.username;
    const newQuestion = new ClassicQuestion({
      question: `[Contributed by ${createdBy}] ${question}`,
      options,
      correctOption,
      explanation,
      category,
      difficulty,
      approved: false,
      createdBy
    });

    if (await saveSubmission(res, newQuestion, question))
      res.status(201).json({ message: "Question submitted successfully." });
  }
);

router.post(
  "/requestknowledge",
  requireVerifiedPlayer,
  validate({ body: questionSchemas.requestKnowledge }),
  async (req, res) => {
    const { question, answer, difficulty } = req.body;
    if (!(await isQuestionPicture(question))) return refuseMissingPicture(res);
    const newQuestion = new KnowledgeQuestion({
      question,
      correctOption: answer,
      difficulty,
      approved: false,
      createdBy: req.user.username
    });

    if (await saveSubmission(res, newQuestion, question))
      res.status(201).json({ message: "Question submitted successfully." });
  }
);

export default router;

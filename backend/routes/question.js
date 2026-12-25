import express from "express";
import { answersMatch } from "../game/rules.js";
import { audited } from "../utils/audit.js";
import { BUMP, atStamp, isStale, stamped } from "../utils/changeStamp.js";
import { respondModerated } from "../utils/moderationMail.js";
import {
  refuseApproval,
  refuseSave,
  refuseUnmatched
} from "../utils/moderationRefusals.js";
import {
  questionApproved,
  questionDeleted,
  questionEdited,
  questionRejected
} from "../utils/questionMailTemplates.js";
import { withdrawPuzzles } from "../models/DailyPuzzle.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { settleReports } from "../models/QuestionReport.js";
import { adjustAnswerName } from "../models/AnswerName.js";
import { isQuestionPicture, removeUnshown } from "../utils/pictures.js";
import { hashOf } from "../utils/picturePath.js";
import {
  MODELS,
  UNFINISHED_REMOVAL,
  dropCorpusRows,
  isPlayable,
  removeQuestion
} from "../game/questionBank.js";
import { requireVerifiedPlayer, staff } from "./authMiddleware.js";
import {
  queuePage,
  respondInvalid,
  schemas,
  validate
} from "../utils/validate.js";
import {
  checkUpdate,
  pictureRights,
  questionSchemas,
  validateBodyByType
} from "../utils/questionSchemas.js";
import {
  queuePageOf,
  saveSubmission,
  searchPageOf
} from "../utils/questionQueue.js";
import { changesScreenedText, screenSubmission } from "../utils/screen.js";

const router = express.Router();

// What is stored of a claim: the name comes from the session, never from the body.
const rightsOf = ({ user }, { source }) => ({
  confirmedBy: user.username,
  source: new URL(source).href,
  at: new Date()
});

const refuseMissingPicture = (res) =>
  respondInvalid(res, {
    issues: [{ message: "Upload a picture for this question." }]
  });

// A new picture has to be a stored upload with a claim of its own. Answers what to store of the
// claim, or sends the 400 and answers nothing.
async function rightsForNewPicture(req, res, picture) {
  if (!(await isQuestionPicture(picture)))
    return void refuseMissingPicture(res);
  const claim = pictureRights.safeParse(req.body.rights);
  if (!claim.success) return void respondInvalid(res, claim.error);
  return rightsOf(req, claim.data);
}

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
const saveGuards = [...idGuards, validate({ body: stamped })];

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

  // Only a waiting question matches, so two approvals cannot both win and mail; and only the
  // version the moderator saw.
  const { __v: stamp, ...change } = req.body;
  const approved = await audited(req, async (txn, record) => {
    const stored = await Model.findOneAndUpdate(
      {
        _id: questionId,
        approved: false,
        retired: { $ne: true },
        ...atStamp(stamp)
      },
      {
        $set: { ...change, approved: true, approvedBy: req.user.username },
        $inc: BUMP,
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
  if (!approved) return refuseApproval(res, Model, questionId);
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

// A new answer or new options ask for something else than what was played so far. A Knowledge
// answer changed only in what typing ignores, such as its case or spacing, is the same answer.
const asksAnew = (type, data, stored) =>
  data.options !== undefined ||
  (data.correctOption !== undefined &&
    !(
      type === "knowledge" &&
      answersMatch(data.correctOption, stored.correctOption)
    ));

// The write of an edit. One that asks anew also starts the play figures over and forgets the
// accepted spellings; when the question was last shown stays. One that changes the words the
// screen read drops its mark.
const editOf = (type, data, anew) => {
  const unset = {
    ...(anew && { "stats.picks": "", aliases: "" }),
    ...(changesScreenedText(type, data) && { screen: "" })
  };
  return {
    $set: anew ? { ...data, "stats.answered": 0, "stats.correct": 0 } : data,
    ...(Object.keys(unset).length > 0 && { $unset: unset })
  };
};

router.put("/update-:type/:questionId", saveGuards, async (req, res) => {
  const { type, questionId } = req.params;
  const Model = MODELS[type];

  // A retired question is gone for moderators: a running game may still read it, nobody edits it.
  const live = { _id: questionId, retired: { $ne: true } };
  const stored = await Model.findOne(live).lean();
  // Before the fields are checked: a stale copy also differs where somebody else changed them.
  if (!stored || isStale(req.body.__v, stored))
    return refuseSave(res, Model, live);
  const { data, error } = checkUpdate(type, req.body, stored);
  if (error) return respondInvalid(res, error);
  // `data` holds only changed fields, so a picture stored under an earlier rule stays editable.
  // Without a new picture no claim is read: the dashboard sends the stored question back whole,
  // and a stored claim stays with the picture it was made for.
  if (type === "knowledge" && data.question !== undefined) {
    data.rights = await rightsForNewPicture(req, res, data.question);
    if (!data.rights) return;
  }

  const anew = asksAnew(type, data, stored);
  // The document as it was at the moment of the write, so the old answer is the one this write
  // replaced even when two edits or an approval land together.
  const before = await audited(req, async (txn, record) => {
    const replaced = await Model.findOneAndUpdate(
      { ...live, ...atStamp(req.body.__v) },
      { ...editOf(type, data, anew), $inc: BUMP },
      { returnDocument: "before", session: txn }
    ).lean();
    // A replaced picture is taken down.
    if (replaced && type === "knowledge" && data.question !== undefined) {
      await removeUnshown(replaced.question, txn);
      await withdrawPuzzles({ questionId: replaced._id }, txn);
    }
    // The old answer's tally and dismissal rows do not fit a asked-anew answer.
    if (replaced && anew) await dropCorpusRows([questionId], txn);
    if (replaced)
      await record({
        action: "question_update",
        target: `${type}:${questionId}`,
        detail: `changed ${Object.keys(data).join(", ")}`
      });
    return replaced;
  });
  if (!before) return refuseSave(res, Model, live);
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

// The submission is stored: answered at once, and screened without being waited for.
function acceptSubmission(res, question) {
  res.status(201).json({ message: "Question submitted successfully." });
  screenSubmission(question);
}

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
      acceptSubmission(res, newQuestion);
  }
);

router.post(
  "/requestknowledge",
  requireVerifiedPlayer,
  validate({ body: questionSchemas.requestKnowledge }),
  async (req, res) => {
    const { question, answer, difficulty, rights } = req.body;
    if (!(await isQuestionPicture(question))) return refuseMissingPicture(res);
    const newQuestion = new KnowledgeQuestion({
      question,
      correctOption: answer,
      difficulty,
      rights: rightsOf(req, rights),
      approved: false,
      createdBy: req.user.username
    });

    if (await saveSubmission(res, newQuestion, question))
      acceptSubmission(res, newQuestion);
  }
);

export default router;

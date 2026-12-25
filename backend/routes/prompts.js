// The staff editor of the open prompts and of the answers players suggest for them.
import express, { Router } from "express";
import mongoose from "mongoose";
import { matchAnswer } from "../game/crowd.js";
import AnswerTally from "../models/AnswerTally.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Prompt from "../models/Prompt.js";
import { audited } from "../utils/audit.js";
import { promptSchemas } from "../utils/promptSchemas.js";
import { escapeRegex, validate } from "../utils/validate.js";
import { staff } from "./authMiddleware.js";

const PAGE_SIZE = 50;
const MAX_LISTED = 50;
const NOT_FOUND = "Prompt not found.";
const oneOf = validate({ params: promptSchemas.params });

const router = Router();
// A prompt of 40 long answers with their aliases needs the room.
router.use(staff, express.json({ limit: "64kb" }));

// What the editor is told of a stored prompt; who wrote it stays out.
const editorView = ({ _id, question, answers, approved, __v }) => ({
  _id,
  question,
  answers,
  approved,
  // The stamp a save or delete must name, so an older editor cannot overwrite newer changes.
  version: __v,
  answerCount: answers.length
});

router.get("/", validate({ query: promptSchemas.list }), async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const filter = req.query.q
    ? { question: { $regex: escapeRegex(req.query.q), $options: "i" } }
    : {};
  const [prompts, total] = await Promise.all([
    Prompt.find(filter)
      .sort({ _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean(),
    Prompt.countDocuments(filter)
  ]);
  res.json({
    prompts: prompts.map(editorView),
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    total
  });
});

router.post("/", validate({ body: promptSchemas.create }), async (req, res) => {
  const prompt = await audited(req, async (txn, record) => {
    const [created] = await Prompt.create(
      [{ ...req.body, approved: true, createdBy: req.user.username }],
      { session: txn }
    );
    await record({ action: "prompt_create", target: `prompt:${created._id}` });
    return created.toObject();
  });
  res
    .status(201)
    .json({ message: "Prompt created.", prompt: editorView(prompt) });
});

// Each `_id` sent must be an answer of the prompt, and only once.
function sendsOwnIds(sent, stored) {
  const unused = new Set(stored.map((answer) => String(answer._id)));
  return sent.every(({ _id }) => !_id || unused.delete(_id));
}

router.put(
  "/:id",
  oneOf,
  validate({ body: promptSchemas.update }),
  async (req, res) => {
    const { id } = req.params;
    try {
      const reply = await audited(req, async (txn, record) => {
        const prompt = await Prompt.findById(id).session(txn);
        if (!prompt) throw refusal(404, NOT_FOUND);
        // The save names the stamp its form read; a newer one means changes it never saw.
        if (prompt.__v !== req.body.version) throw refusal(409, NOT_SAVED);
        if (!sendsOwnIds(req.body.answers, prompt.answers)) {
          throw refusal(400, "Unknown or repeated answer id.");
        }
        prompt.set({
          question: req.body.question,
          answers: req.body.answers,
          approved: req.body.approved
        });
        await prompt.save();
        await record({ action: "prompt_update", target: `prompt:${id}` });
        return {
          message: "Prompt saved.",
          prompt: editorView(prompt.toObject())
        };
      });
      res.json(reply);
    } catch (error) {
      // Two saves of one prompt race on its version stamp; mongoose reports that as its own error.
      if (error.name === "VersionError") {
        return res.status(409).json({ message: NOT_SAVED });
      }
      refused(res, error);
    }
  }
);

// A running match plays on its own copy of the prompt.
router.delete(
  "/:id",
  oneOf,
  validate({ body: promptSchemas.remove }),
  async (req, res) => {
    const { id } = req.params;
    try {
      await audited(req, async (txn, record) => {
        const prompt = await Prompt.findById(id).session(txn);
        if (!prompt) throw refusal(404, NOT_FOUND);
        if (prompt.__v !== req.body.version) throw refusal(409, NOT_SAVED);
        await Prompt.deleteOne({ _id: id }, { session: txn });
        // The prompt's queue and the answers counted for it mean nothing without it.
        await AnswerTally.deleteMany(
          { questionId: id, kind: "prompt" },
          { session: txn }
        );
        await CrowdAnswer.deleteMany({ prompt: id }, { session: txn });
        await record({ action: "prompt_delete", target: `prompt:${id}` });
      });
      res.json({ message: "Prompt deleted." });
    } catch (error) {
      refused(res, error);
    }
  }
);

router.get("/:id/suggestions", oneOf, async (req, res) => {
  const { id } = req.params;
  if (!(await Prompt.exists({ _id: id }))) {
    return res.status(404).json({ message: NOT_FOUND });
  }
  const suggestions = await AnswerTally.find(
    { questionId: id, kind: "prompt" },
    { _id: 0, norm: 1, sample: 1, count: 1 }
  )
    .sort({ count: -1, norm: 1 })
    .limit(MAX_LISTED)
    .lean();
  res.json({ suggestions });
});

// Thrown inside the transaction, so that the caller answers its status and words.
const refusal = (status, message) =>
  Object.assign(new Error(message), { status });

const NOT_SAVED =
  "The prompt changed while it was open. Load it and try again.";

// Answers a refusal the transaction threw, or hands a real failure on to the error handler.
function refused(res, error) {
  if (!error.status) throw error;
  res.status(error.status).json({ message: error.message });
}

async function takeFromQueue(questionId, norm, txn) {
  const { deletedCount } = await AnswerTally.deleteOne(
    { questionId, norm, kind: "prompt" },
    { session: txn }
  );
  if (!deletedCount) throw refusal(404, "Suggestion not found.");
}

// A name is compared as typed answers are, which a filter cannot do: two adds at once write the
// same prompt, so the later one runs again and reads the answer of the first.
async function addAnswer(id, { name, tier }, txn) {
  const prompt = await Prompt.findById(id).session(txn).lean();
  if (!prompt) throw refusal(404, NOT_FOUND);
  if (matchAnswer(prompt, name)) {
    throw refusal(409, "The prompt already has that answer.");
  }
  const answer = {
    _id: new mongoose.Types.ObjectId(),
    name,
    aliases: [],
    tier
  };
  // No `runValidators`: on a push the model's list rules would judge the new answer alone. The
  // version moves with it, so a save that read the prompt before this add cannot overwrite it.
  const { modifiedCount } = await Prompt.updateOne(
    { _id: id, "answers.39": { $exists: false } },
    { $push: { answers: answer }, $inc: { __v: 1 } },
    { session: txn }
  );
  if (!modifiedCount) {
    // Fewer than 40 answers and no write means the prompt is gone: say so, not "full".
    const stillThere = await Prompt.exists({ _id: id }).session(txn);
    throw refusal(
      stillThere ? 409 : 404,
      stillThere ? "The prompt already has 40 answers." : NOT_FOUND
    );
  }
  return answer;
}

router.post(
  "/:id/suggestions/resolve",
  oneOf,
  validate({ body: promptSchemas.resolve }),
  async (req, res) => {
    const { id } = req.params;
    const { action, norm } = req.body;
    try {
      const reply = await audited(req, async (txn, record) => {
        // A missing prompt has nothing to resolve, whether the row is added or dismissed.
        if (!(await Prompt.exists({ _id: id }).session(txn))) {
          throw refusal(404, NOT_FOUND);
        }
        await takeFromQueue(id, norm, txn);
        const answer =
          action === "add" ? await addAnswer(id, req.body, txn) : undefined;
        await record({
          action: `prompt_suggestion_${action}`,
          target: `prompt:${id}`
        });
        // An add moves the version stamp, so the editor's next save names the new one.
        const version = answer
          ? (await Prompt.findById(id).session(txn).lean()).__v
          : undefined;
        return {
          message: answer ? "Answer added." : "Suggestion dismissed.",
          answer,
          version
        };
      });
      res.json(reply);
    } catch (error) {
      if (!error.status) throw error;
      res.status(error.status).json({ message: error.message });
    }
  }
);

export default router;

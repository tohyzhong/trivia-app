import express from "express";
import { z } from "zod";
import {
  MIN_ALIAS_COUNT,
  MIN_ANSWERED,
  signalsOf
} from "../game/corpusSignals.js";
import { MODELS, PLAYABLE } from "../game/questionBank.js";
import AnswerName from "../models/AnswerName.js";
import AnswerTally, { WRONG_ANSWERS } from "../models/AnswerTally.js";
import CorpusDismissal from "../models/CorpusDismissal.js";
import { audited } from "../utils/audit.js";
import { BUMP } from "../utils/changeStamp.js";
import { questionSchemas } from "../utils/questionSchemas.js";
import { validate } from "../utils/validate.js";
import { staff } from "./authMiddleware.js";

const router = express.Router();

const PAGE_SIZE = 50;
const MAX_ALIASES = 10;
const STALE = "This signal is out of date.";
const KNOWN_NAME = "This spelling is another question's answer.";
// What the signal rules and their evidence read.
const FIELDS = "difficulty stats correctOption options aliases reportCount";

// The questions a signal of each type can come from, so that no other is read.
const answeredEnough = () => ({ "stats.answered": { $gte: MIN_ANSWERED } });
const CANDIDATES = {
  difficulty: answeredEnough,
  "answer-key": answeredEnough,
  alias: async () => ({
    _id: {
      $in: await AnswerTally.distinct("questionId", {
        ...WRONG_ANSWERS,
        nearMiss: true,
        count: { $gte: MIN_ALIAS_COUNT }
      })
    }
  }),
  unplayed: () => ({})
};

async function currentSignals(type, format) {
  const questions = await MODELS[format]
    .find({ ...PLAYABLE, ...(await CANDIDATES[type]()) }, FIELDS)
    .lean();
  const tallies =
    format === "knowledge"
      ? await AnswerTally.find(
          {
            ...WRONG_ANSWERS,
            questionId: { $in: questions.map((q) => q._id) }
          },
          "questionId norm sample count nearMiss"
        ).lean()
      : [];
  return signalsOf(type, format, questions, tallies, new Date());
}

const dismissalOf = (questionId, key) => `${questionId} ${key}`;

async function undismissed(signals) {
  const rows = await CorpusDismissal.find(
    { questionId: { $in: signals.map((s) => s.question._id) } },
    "questionId key"
  ).lean();
  const dismissed = new Set(
    rows.map((row) => dismissalOf(row.questionId, row.key))
  );
  return signals.filter(
    (s) => !dismissed.has(dismissalOf(s.question._id, s.key))
  );
}

// A spelling signal is never the question's own answer, so a name it spells is another question's:
// accepting it would make typing that meme's name score here.
// shortcut: names are compared exactly, while play also ignores spaces and punctuation; settle it
// when the two matching modules are joined.
const answerNames = (norms) => ({ norm: { $in: norms }, count: { $gt: 0 } });
const spellingOf = (key) => key.slice("alias:".length);

async function markKnownNames(signals) {
  const norms = signals.map((signal) => spellingOf(signal.key));
  const known = new Set(await AnswerName.distinct("norm", answerNames(norms)));
  return signals.map((signal) =>
    known.has(spellingOf(signal.key))
      ? { ...signal, evidence: { ...signal.evidence, knownName: true } }
      : signal
  );
}

// The signals with their whole stored questions, as the question search answers them.
async function withQuestions(format, signals) {
  const stored = await MODELS[format]
    .find({ _id: { $in: signals.map((s) => s.question._id) } })
    .lean();
  const byId = new Map(stored.map((q) => [String(q._id), q]));
  return signals.flatMap((signal) => {
    const question = byId.get(String(signal.question._id));
    return question
      ? [{ ...signal, question: { ...question, type: format } }]
      : [];
  });
}

// A change the question no longer allows; thrown inside the transaction, so nothing of it is kept.
class Refusal extends Error {}

async function setDifficulty(Model, { question, evidence }, session) {
  const { _id, difficulty } = question;
  const { matchedCount } = await Model.updateOne(
    { _id, retired: { $ne: true }, difficulty },
    { $set: { difficulty: evidence.suggested }, $inc: BUMP },
    { session }
  );
  if (!matchedCount) throw new Refusal(STALE);
  return `difficulty ${difficulty}->${evidence.suggested}`;
}

async function whyNotAccepted(Model, _id, session) {
  const now = await Model.findOne(
    { _id, retired: { $ne: true } },
    "aliases"
  ).session(session);
  if (!now) return STALE;
  return now.aliases?.length >= MAX_ALIASES
    ? `This question already has ${MAX_ALIASES} accepted spellings.`
    : "This question was edited.";
}

// The tally row goes first: of two admins accepting one spelling, only one finds it.
async function addAlias(Model, { question, key }, session) {
  const { _id, correctOption } = question;
  const norm = spellingOf(key);
  if (await AnswerName.exists(answerNames([norm])).session(session))
    throw new Refusal(KNOWN_NAME);
  const { deletedCount } = await AnswerTally.deleteOne(
    { ...WRONG_ANSWERS, questionId: _id, norm },
    { session }
  );
  if (!deletedCount) throw new Refusal(STALE);
  const accepted = await Model.findOneAndUpdate(
    {
      _id,
      retired: { $ne: true },
      correctOption,
      [`aliases.${MAX_ALIASES - 1}`]: { $exists: false }
    },
    { $addToSet: { aliases: norm }, $inc: BUMP },
    { session }
  );
  if (!accepted) throw new Refusal(await whyNotAccepted(Model, _id, session));
  return `alias ${norm}`;
}

const APPLY = { difficulty: setDifficulty, alias: addAlias };

const format = z.enum(["classic", "knowledge"], "Invalid question type.");

const signalsQuery = z
  .strictObject({
    type: z.enum(
      ["difficulty", "alias", "answer-key", "unplayed"],
      "Invalid signal type."
    ),
    format,
    // 0 to 1000.
    page: z
      .string()
      .regex(/^(0|[1-9]\d{0,2}|1000)$/, "Invalid page.")
      .optional()
  })
  .refine(
    (query) => query.type !== "alias" || query.format === "knowledge",
    "Accepted spellings are for Knowledge questions only."
  );

const signalRef = {
  questionId: questionSchemas.params.shape.questionId,
  format
};
const keyMatching = (pattern) => z.string().regex(pattern, "Invalid signal.");
// Only these two types can be applied; the value comes from the server's own reading.
const applyBody = z.strictObject({
  ...signalRef,
  key: keyMatching(/^(difficulty:[1-5]|alias:.{1,40})$/u)
});
const dismissBody = z.strictObject({
  ...signalRef,
  key: keyMatching(/^(difficulty:[1-5]|alias:.{1,40}|answer-key|unplayed)$/u)
});

router.post(
  "/apply",
  [staff, validate({ body: applyBody })],
  async (req, res) => {
    const { questionId, format: bank, key } = req.body;
    const type = key.split(":")[0];
    const signal = (await undismissed(await currentSignals(type, bank))).find(
      (s) => s.key === key && String(s.question._id) === questionId
    );
    if (!signal) return res.status(409).json({ message: STALE });
    try {
      await audited(req, async (txn, record) => {
        const detail = await APPLY[type](MODELS[bank], signal, txn);
        const target = `${bank}:${questionId}`;
        await record({ action: "corpus_apply", target, detail });
      });
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return res.status(409).json({ message: error.message });
    }
    res.json({ message: "Applied." });
  }
);

router.post(
  "/dismiss",
  [staff, validate({ body: dismissBody })],
  async (req, res) => {
    const { questionId, format: bank, key } = req.body;
    const live = { _id: questionId, retired: { $ne: true } };
    if (!(await MODELS[bank].exists(live)))
      return res.status(404).json({ message: "Question not found." });
    await audited(req, async (txn, record) => {
      const { upsertedCount } = await CorpusDismissal.updateOne(
        { questionId, key },
        { $setOnInsert: { by: req.user.username, at: new Date() } },
        { upsert: true, session: txn }
      );
      // A repeat changes nothing, so it leaves no row.
      if (!upsertedCount) return;
      const target = `${bank}:${questionId}`;
      await record({ action: "corpus_dismiss", target, detail: key });
    });
    res.json({ message: "Dismissed." });
  }
);

router.get(
  "/signals",
  [staff, validate({ query: signalsQuery })],
  async (req, res) => {
    const { type, format: bank } = req.query;
    const from = Number(req.query.page ?? 0) * PAGE_SIZE;
    const signals = await undismissed(await currentSignals(type, bank));
    const listed = signals.slice(from, from + PAGE_SIZE);
    const marked = type === "alias" ? await markKnownNames(listed) : listed;
    res.json({
      signals: await withQuestions(bank, marked),
      hasMore: signals.length > from + PAGE_SIZE
    });
  }
);

export default router;

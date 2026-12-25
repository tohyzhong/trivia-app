// The staff list of the memes Meme 20 Questions can hide.
import express from "express";
import { z } from "zod";
import { answerKey } from "../game/rules.js";
import TwentyQAnswer from "../models/TwentyQAnswer.js";
import TwentyQMeme, { LIMITS } from "../models/TwentyQMeme.js";
import { audited } from "../utils/audit.js";
import { isDuplicateKey } from "../utils/http.js";
import { questionSchemas } from "../utils/questionSchemas.js";
import { escapeRegex, noNul, validate } from "../utils/validate.js";
import { staff } from "./authMiddleware.js";

const router = express.Router();
const PAGE_SIZE = 50;

const text = (label, min, max) => {
  const message = `${label} must be between ${min} and ${max} characters (inclusive).`;
  return z
    .string(message)
    .trim()
    .min(min, message)
    .max(max, message)
    .refine(noNul, "Text cannot contain null characters.");
};

// The editor splits its one aliases field on commas, so an alias cannot hold one.
const alias = text("Each alias", 1, LIMITS.alias).refine(
  (value) => !value.includes(","),
  "An alias cannot contain a comma."
);

const memeFields = {
  name: text("Name", 1, LIMITS.name),
  aliases: z
    .array(alias, "Aliases must be a list.")
    .max(LIMITS.aliases, `A meme can have at most ${LIMITS.aliases} aliases.`),
  description: text(
    "Description",
    LIMITS.description.min,
    LIMITS.description.max
  )
};
const textsOf = ({ name, aliases }) => [name, ...aliases];
const keysOf = (meme) => textsOf(meme).map(answerKey);

// The unique index compares memes with each other, not the texts of one meme.
const ownTextsApart = (meme, ctx) => {
  const keys = keysOf(meme);
  const repeated = textsOf(meme).find((_, i) => keys.indexOf(keys[i]) < i);
  if (repeated !== undefined)
    ctx.addIssue({
      code: "custom",
      message: `"${repeated}" repeats another name or alias of this meme.`
    });
};

// A name or alias is told as a guess would be compared: case and spacing do not hide it. One made
// of symbols has no words to fold and is looked for as written.
const toldBy = (description, text) =>
  /[\p{L}\p{N}]/u.test(text)
    ? answerKey(description).includes(answerKey(text))
    : description.normalize("NFKC").includes(answerKey(text));

// The judge answers from the description, so it must not say which meme it is. A meme stored
// before this rule is drawn as it is; its next edit has to mend it.
const nameUntold = (meme, ctx) => {
  const told = textsOf(meme).find((t) => toldBy(meme.description, t));
  if (told !== undefined)
    ctx.addIssue({
      code: "custom",
      message: `The description contains "${told}". Describe the meme without its name or aliases.`
    });
};

// The change stamp the meme had when it was read.
const stamp = z.int("Reload the meme and try again.").min(0);
const newMeme = z
  .strictObject(memeFields)
  .superRefine(ownTextsApart)
  .superRefine(nameUntold);
const changedMeme = z
  .strictObject({
    ...memeFields,
    approved: z.boolean("Approved must be true or false."),
    __v: stamp
  })
  .superRefine(ownTextsApart)
  .superRefine(nameUntold);
const idParams = z.strictObject({
  id: questionSchemas.params.shape.questionId
});
const NOT_FOUND = { message: "Meme not found." };
const STALE = {
  message: "This meme was changed by someone else. Reload it and try again."
};

// `page` is 1-based; `q` is part of a name or of an alias, and no longer than one.
const listQuery = z.strictObject({
  page: z
    .string()
    .regex(/^[1-9]\d{0,5}$/, "Invalid page.")
    .optional(),
  q: z
    .string()
    .max(60)
    .refine(noNul, "Text cannot contain null characters.")
    .optional()
});

const stored = (fields) => ({ ...fields, keys: keysOf(fields) });

// Answers given about a meme as it was no longer hold; they leave in the write that changes it.
const forgetAnswers = (meme, txn) =>
  TwentyQAnswer.deleteMany({ meme: meme._id }, { session: txn });

// Why a write that names a stamp matched nothing.
async function refuseWrite(id, res) {
  if (await TwentyQMeme.exists({ _id: id })) return res.status(409).json(STALE);
  res.status(404).json(NOT_FOUND);
}

router.get("/", [staff, validate({ query: listQuery })], async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const part = {
    $regex: escapeRegex(String(req.query.q ?? "")),
    $options: "i"
  };
  const filter = { $or: [{ name: part }, { aliases: part }] };
  const [memes, total] = await Promise.all([
    TwentyQMeme.find(filter, "-keys")
      .sort({ "keys.0": 1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean(),
    TwentyQMeme.countDocuments(filter)
  ]);
  res.json({ memes, page, pages: Math.ceil(total / PAGE_SIZE), total });
});

// Which of the texts another meme (not `id`) already answers to, and which meme that is.
async function clashOf(meme, id) {
  const holder = await TwentyQMeme.findOne({
    keys: { $in: keysOf(meme) },
    // A new meme has no id to leave out.
    ...(id && { _id: { $ne: id } })
  }).lean();
  // The other meme can have been deleted or renamed since the write was refused.
  if (!holder) return "That name or alias was just taken. Try again.";
  const text = textsOf(meme).find((t) => holder.keys.includes(answerKey(t)));
  return `"${text}" is already taken by the meme "${holder.name}".`;
}

// The unique index refuses the write; the other meme is looked up only to name it.
async function writeNamed(req, res, write) {
  try {
    await write();
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    res.status(400).json({ message: await clashOf(req.body, req.params.id) });
  }
}

router.post("/", [staff, validate({ body: newMeme })], (req, res) =>
  writeNamed(req, res, async () => {
    const meme = await audited(req, async (txn, record) => {
      const [created] = await TwentyQMeme.create(
        [{ ...stored(req.body), createdBy: req.user.username }],
        { session: txn }
      );
      await record({
        action: "meme_create",
        target: `meme:${created.id}`,
        detail: created.name
      });
      return created;
    });
    res.status(201).json({ meme });
  })
);

router.put(
  "/:id",
  [staff, validate({ params: idParams, body: changedMeme })],
  (req, res) =>
    writeNamed(req, res, async () => {
      const { __v, ...fields } = req.body;
      const meme = await audited(req, async (txn, record) => {
        // Nothing matches a meme saved by someone else since it was read.
        const changed = await TwentyQMeme.findOneAndUpdate(
          { _id: req.params.id, __v },
          { $set: stored(fields), $inc: { __v: 1 } },
          { session: txn, returnDocument: "after" }
        );
        if (!changed) return changed;
        await forgetAnswers(changed, txn);
        await record({
          action: "meme_update",
          target: `meme:${changed.id}`,
          detail: changed.name
        });
        return changed;
      });
      if (meme) return res.json({ meme });
      await refuseWrite(req.params.id, res);
    })
);

// A running match holds its own copy of a meme, so removing one does not reach it.
router.delete(
  "/:id",
  [staff, validate({ params: idParams, body: z.strictObject({ __v: stamp }) })],
  async (req, res) => {
    const meme = await audited(req, async (txn, record) => {
      // Nothing matches a meme saved by someone else since it was read.
      const removed = await TwentyQMeme.findOneAndDelete(
        { _id: req.params.id, __v: req.body.__v },
        { session: txn }
      );
      if (!removed) return removed;
      await forgetAnswers(removed, txn);
      await record({
        action: "meme_delete",
        target: `meme:${removed.id}`,
        detail: removed.name
      });
      return removed;
    });
    if (!meme) return refuseWrite(req.params.id, res);
    res.json({ message: "Meme deleted." });
  }
);

export default router;

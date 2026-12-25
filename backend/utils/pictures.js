import { createHash } from "node:crypto";
import sharp from "sharp";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby, { IN_A_MATCH, heldQuestionIds } from "../models/Lobby.js";
import Picture from "../models/Picture.js";
import Profile from "../models/Profile.js";
import { hashOf, mailCid, pathOf } from "./picturePath.js";

export const PICTURE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif"
];

// A few hundred bytes can claim billions of pixels. The website shrinks a picture before it
// uploads it, so real uploads are far below this.
export const MAX_PIXELS = 16_000_000;
export const TIMEOUT_SECONDS = 5;
// One decode can hold hundreds of megabytes and the server may have only 512 MiB, so only this
// many run at once.
const MAX_DECODES = 1;
let decoding = 0;
const waiting = [];
// The messages of sharp that blame the server, not the file.
const SERVER_FAILURE = /^timeout:|out of memory/;
const SIZES = {
  profile: { width: 256, height: 256, fit: "cover" },
  // The height is capped too: a narrow, very tall picture would otherwise weigh megabytes.
  question: {
    width: 800,
    height: 1600,
    fit: "inside",
    withoutEnlargement: true
  }
};

/** What `savePicture` answers when the server is decoding as many pictures as it will. */
export const BUSY = Symbol("busy");

// The type the leading bytes declare. Only these four reach the image library, so none of its
// other readers (SVG, TIFF, PDF) is ever run on a player's file.
function sniffType(bytes) {
  const head = bytes.toString("latin1", 0, 12);
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (/^GIF8[79]a/.test(head)) return "image/gif";
  if (head.startsWith("RIFF") && head.endsWith("WEBP")) return "image/webp";
  return null;
}

/**
 * Runs `decode` once a decode slot is free and holds the slot until it is over. It is taken before
 * this returns when one is free.
 */
export async function inDecodeSlot(decode) {
  while (decoding >= MAX_DECODES)
    await new Promise((resolve) => waiting.push(resolve));
  decoding += 1;
  try {
    return await decode();
  } finally {
    decoding -= 1;
    waiting.shift()?.();
  }
}

// A new WebP of the first frame, upright and without metadata, or null when the file cannot be
// read within the limits. Throws when the server failed to decode it.
async function rebuild(bytes, kind) {
  try {
    return await inDecodeSlot(() =>
      sharp(bytes, {
        autoOrient: true,
        failOn: "error",
        limitInputPixels: MAX_PIXELS
      })
        .resize(SIZES[kind])
        .webp()
        .timeout({ seconds: TIMEOUT_SECONDS })
        .toBuffer({ resolveWithObject: true })
    );
  } catch (error) {
    if (SERVER_FAILURE.test(error.message)) throw error;
    console.error("An uploaded picture was not decoded:", error.message);
    return null;
  }
}

/**
 * Rebuilds and stores an uploaded file and returns its path, null when `bytes` are not a picture
 * of the `declared` type, or `BUSY` with nothing decoded or stored.
 */
export async function savePicture({ bytes, declared, kind, uploader }) {
  if (!declared || !Buffer.isBuffer(bytes) || sniffType(bytes) !== declared)
    return null;
  if (decoding >= MAX_DECODES) return BUSY;
  const rebuilt = await rebuild(bytes, kind);
  if (!rebuilt) return null;
  const { data, info } = rebuilt;
  const hash = createHash("sha256").update(data).digest("hex");
  await Picture.updateOne(
    { _id: hash },
    {
      $setOnInsert: {
        bytes: data,
        type: "image/webp",
        width: info.width,
        height: info.height,
        kind,
        uploader
      },
      ...(kind === "question" && { $set: { forQuestion: true } })
    },
    { upsert: true }
  );
  return pathOf(hash);
}

/**
 * The attachments of a mail about a question: its uploaded picture, as a JPEG because many mail
 * clients do not show WebP, or none. `takenDown` is the picture when it is no longer stored.
 */
export async function mailAttachments(path, takenDown) {
  const hash = hashOf(path);
  const stored = takenDown ?? (hash && (await Picture.findById(hash)));
  if (!stored) return [];
  const content = await sharp(stored.bytes)
    .flatten({ background: "#ffffff" })
    .jpeg()
    .toBuffer();
  const cid = mailCid(path);
  return [
    { filename: "question.jpg", content, contentType: "image/jpeg", cid }
  ];
}

/** Whether `path` is a stored picture that has come through the question route. */
export async function isQuestionPicture(path) {
  const hash = hashOf(path);
  return Boolean(
    hash && (await Picture.exists({ _id: hash, forQuestion: true }))
  );
}

// The hashes of those `paths` that a profile, or a question matching `filter`, shows.
async function shownAmong(paths, session, filter) {
  const profiles = await Profile.find(
    { profilePicture: { $in: paths } },
    "profilePicture",
    { session }
  ).lean();
  const questions = await KnowledgeQuestion.find(
    { ...filter, question: { $in: paths } },
    "question",
    { session }
  ).lean();
  return [
    ...profiles.map((p) => hashOf(p.profilePicture)),
    ...questions.map((q) => hashOf(q.question))
  ];
}

// A removed question shows its picture only while a match holds it. What matches hold is asked
// only when a removed question names one of `paths`: it reads every running match.
const stillRead = async (paths, session) => {
  const banked = { retired: { $ne: true } };
  const removed = await KnowledgeQuestion.exists({
    question: { $in: paths },
    retired: true
  }).session(session ?? null);
  return removed
    ? { $or: [banked, { _id: { $in: await heldQuestionIds(session) } }] }
    : banked;
};

// The hashes of those `paths` that the open round of a match shows. A lobby keeps its own copy of
// the question, so a picture replaced in the bank is still on those screens.
async function onScreen(paths, session) {
  const lobbies = await Lobby.find(
    { ...IN_A_MATCH, "gameState.question.question": { $in: paths } },
    "gameState.question.question",
    { session }
  ).lean();
  return lobbies.map((l) => hashOf(l.gameState.question.question));
}

/** The pictures waiting for a round to move on, as `{ _id, question: path }`. */
export async function duePictures() {
  const due = await Picture.find({ removalDue: true }, "_id").lean();
  return due.map(({ _id }) => ({ _id, question: pathOf(_id) }));
}

/**
 * Takes down the uploaded picture at `path` unless a profile, a question still in the bank or one a
 * match holds shows it, and answers the removed picture or null. One the open round of a match
 * still shows stays, marked for the purge: it can be read by its address until the match that
 * shows it ends; if that lobby stalls, until the idle clean-up removes the lobby (up to about an
 * hour); then until the next clean-up run (up to 30 minutes more). Uploading it again does not
 * lift the mark: a question has to show it. Call this after the write that stopped showing it. Any
 * other stored value is left alone.
 */
export async function removeUnshown(path, session) {
  const hash = hashOf(path);
  if (!hash) return null;
  // Two transactions removing at once each still see the other's question. Writing the picture
  // makes them conflict, so one runs again and sees what the other did.
  await Picture.updateOne(
    { _id: hash },
    { $inc: { removalChecks: 1 } },
    { session }
  );
  const filter = await stillRead([path], session);
  if ((await shownAmong([path], session, filter)).length) {
    await Picture.updateOne(
      { _id: hash },
      { $unset: { removalDue: "" } },
      { session }
    );
    return null;
  }
  if ((await onScreen([path], session)).length) {
    await Picture.updateOne(
      { _id: hash },
      { $set: { removalDue: true } },
      { session }
    );
    return null;
  }
  // The mark goes only with the picture, so a failed removal is tried again.
  return Picture.findOneAndDelete({ _id: hash }, { session });
}

/**
 * Removes the other question pictures `uploader` uploaded that nothing shows, so uploads that are
 * never submitted do not pile up: a player keeps one, the picture at `kept`.
 */
export async function removeUnsubmitted(uploader, kept) {
  const others = await Picture.find(
    { uploader, forQuestion: true, _id: { $ne: hashOf(kept) } },
    "_id"
  ).lean();
  const ids = others.map(({ _id }) => _id);
  const paths = ids.map(pathOf);
  const shown = [
    ...(await shownAmong(paths, undefined, await stillRead(paths))),
    ...(await onScreen(paths))
  ];
  await Picture.deleteMany({
    _id: { $in: ids.filter((id) => !shown.includes(id)) }
  });
}

/**
 * For a deleted account, inside its transaction: removes the pictures it uploaded that no profile
 * or question shows, and takes its name off the others. Call it after the account's profile is
 * removed.
 */
export async function releasePictures(uploader, session) {
  const uploaded = await Picture.find({ uploader }, "_id", { session }).lean();
  const paths = uploaded.map(({ _id }) => pathOf(_id));
  const shown = [
    ...(await shownAmong(paths, session)),
    ...(await onScreen(paths, session))
  ];
  await Picture.deleteMany({ uploader, _id: { $nin: shown } }, { session });
  await Picture.updateMany(
    { uploader },
    { $unset: { uploader: "" } },
    { session }
  );
}

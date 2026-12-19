import express from "express";
import { replaceLobbyPicture } from "../game/membership.js";
import Picture from "../models/Picture.js";
import Profile from "../models/Profile.js";
import { isPictureUpload, limits } from "../utils/limits.js";
import { hashOf } from "../utils/picturePath.js";
import {
  BUSY,
  PICTURE_TYPES,
  removeUnshown,
  removeUnsubmitted,
  savePicture
} from "../utils/pictures.js";
import { requireVerified, requireVerifiedPlayer } from "./authMiddleware.js";

const router = express.Router();

const REFUSED =
  "Upload a JPEG, PNG, WebP or GIF picture of at most 16 million pixels.";
const WAIT_SECONDS = 5;

// Read here rather than app-wide, so only a signed-in player within the rate limit can make the
// server hold 4 MB.
const readImage = express.raw({ type: PICTURE_TYPES, limit: "4mb" });
router.use((req, res, next) =>
  isPictureUpload(req) ? readImage(req, res, next) : next()
);

// The stored picture's path, or null once a refusal has been sent.
async function accept(req, res, kind) {
  const path = await savePicture({
    bytes: req.body,
    declared: req.is(PICTURE_TYPES),
    kind,
    uploader: req.user.username
  });
  if (path === BUSY) {
    res.set("Retry-After", String(WAIT_SECONDS));
    res.status(503).json({
      message: "The server is busy with other pictures. Please try again."
    });
    return null;
  }
  if (!path) res.status(415).json({ message: REFUSED });
  return path;
}

// Hosting a picture needs a verified account. A game ban does not apply: it changes the player's
// own profile only.
router.post("/profile", requireVerified, async (req, res) => {
  const picture = await accept(req, res, "profile");
  if (!picture) return;
  const before = await Profile.findOneAndUpdate(
    { username: { $eq: req.user.username } },
    { $set: { profilePicture: picture } },
    { returnDocument: "before", projection: "profilePicture" }
  ).lean();
  // A sign-up cut short can leave an account without a profile: nothing shows the new picture.
  if (!before) {
    await removeUnshown(picture);
    return res.status(404).json({ message: "Profile not found." });
  }
  // Lobbies keep their own copy of the path: move them on before the old picture goes.
  // shortcut: a join or a second upload in the same instant can keep the old path, a broken avatar
  // until rejoin; count lobby copies as "shown" if that is ever seen.
  await replaceLobbyPicture(req.user.username, picture);
  await removeUnshown(before.profilePicture);
  res.status(201).json({ picture });
});

router.post("/question", requireVerifiedPlayer, async (req, res) => {
  const picture = await accept(req, res, "question");
  if (!picture) return;
  await removeUnsubmitted(req.user.username, picture);
  res.status(201).json({ picture });
});

// Public: profile and leaderboard pages show pictures to anyone. The path names the content, so
// a reply never changes, and the website is another origin.
router.get("/:file", limits.pictureByIp, async (req, res) => {
  const hash = hashOf(`/api/pictures/${req.params.file}`);
  const stored = hash && (await Picture.findById(hash));
  if (!stored) return res.status(404).json({ message: "Picture not found." });
  res.set({
    "Content-Type": stored.type,
    "Content-Security-Policy": "default-src 'none'",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Cross-Origin-Resource-Policy": "cross-origin"
  });
  res.send(stored.bytes);
});

export default router;

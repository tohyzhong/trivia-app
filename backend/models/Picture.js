import mongoose from "mongoose";

const pictureSchema = new mongoose.Schema({
  // SHA-256 (hex) of `bytes`, so the same picture is stored once.
  _id: { type: String },
  bytes: { type: Buffer, required: true },
  type: { type: String, required: true, default: "image/webp" },
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  kind: { type: String, enum: ["profile", "question"], required: true },
  // Set once it has come through the question route and never cleared: a question may show only
  // such a picture, so a player's profile picture cannot be submitted as one.
  forQuestion: { type: Boolean },
  // Counts the checks for a removal; the write is what makes two of them at once conflict.
  removalChecks: { type: Number },
  // Taken down while the open round of a match showed it: the purge comes back for it.
  removalDue: { type: Boolean },
  // Who uploaded it first; removed with their account.
  uploader: { type: String }
});

pictureSchema.index({ uploader: 1 });

const Picture = mongoose.model("Picture", pictureSchema);

export default Picture;

import mongoose from "mongoose";

const pictureSchema = new mongoose.Schema({
  // SHA-256 (hex) of `bytes`, so the same picture is stored once.
  _id: { type: String },
  bytes: { type: Buffer, required: true },
  type: { type: String, required: true, default: "image/webp" },
  width: { type: Number, required: true },
  height: { type: Number, required: true },
  kind: { type: String, enum: ["profile", "question"], required: true },
  // Who uploaded it first; removed with their account.
  uploader: { type: String }
});

pictureSchema.index({ uploader: 1 });

const Picture = mongoose.model("Picture", pictureSchema);

export default Picture;

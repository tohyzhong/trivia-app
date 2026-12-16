import mongoose from "mongoose";

/**
 * One coin purchase per paid checkout session. The record is written in the same transaction that
 * credits the coins, so its unique session id is what makes a purchase pay exactly once, and its
 * payment intent id is how a later refund or dispute finds the purchase to take back.
 */
const paymentSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true },
    paymentIntent: { type: String, required: true, unique: true },
    profile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Profile",
      required: true
    },
    coins: { type: Number, required: true },
    status: {
      type: String,
      enum: ["paid", "refunded", "disputed"],
      default: "paid"
    }
  },
  { timestamps: true }
);

export default mongoose.model("Payment", paymentSchema);

import mongoose from "mongoose";

/**
 * The one record per payment intent that both a credit and a reversal write inside their own
 * transactions, so the two cannot miss each other: running at once they conflict, and the retry
 * sees the other's write. A refund or dispute that names a payment intent no purchase was recorded
 * for yet sets `status` and `reason`; Stripe does not order its events, so the paid event can still
 * arrive, and its credit then records the purchase as already reversed and adds no coins. The
 * unique payment intent makes a redelivery a no-op.
 */
const paymentReversalSchema = new mongoose.Schema(
  {
    paymentIntent: { type: String, required: true, unique: true },
    status: { type: String, enum: ["refunded", "disputed"] },
    reason: { type: String, enum: ["refund", "dispute"] }
  },
  { timestamps: true }
);

export default mongoose.model("PaymentReversal", paymentReversalSchema);

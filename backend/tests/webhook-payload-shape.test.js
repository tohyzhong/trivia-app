import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaymentReversal from "../models/PaymentReversal.js";
import {
  deliver,
  reversalEvent,
  stripeSessionsApi
} from "./helpers/stripeWebhook.js";

let listSessions;

beforeEach(() => {
  listSessions = vi
    .spyOn(stripeSessionsApi, "list")
    .mockResolvedValue({ data: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a refund or dispute that names no payment intent", () => {
  // Stripe sends null for a charge that was not made through a payment intent.
  it.each([
    ["charge.refunded", null],
    ["charge.refunded", ""],
    ["charge.dispute.created", null],
    ["charge.dispute.created", undefined],
    ["charge.refunded", 4200]
  ])(
    "%s with payment_intent %j is acknowledged without a lookup or a stored record",
    async (type, paymentIntent) => {
      const res = await deliver(reversalEvent(type, paymentIntent));

      expect(res.status).toBe(200);
      expect(listSessions).not.toHaveBeenCalled();
      expect(await PaymentReversal.countDocuments()).toBe(0);
    }
  );
});

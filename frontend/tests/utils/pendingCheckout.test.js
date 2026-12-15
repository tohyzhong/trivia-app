import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingCheckout,
  markCheckoutStarted,
  pendingCheckoutBalance
} from "../../src/utils/pendingCheckout";

const MINUTE = 60 * 1000;
const NOW = new Date("2026-01-01T12:00:00Z").getTime();

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pending checkout balance", () => {
  it("gives back the balance recorded before checkout", () => {
    markCheckoutStarted(120);

    expect(pendingCheckoutBalance()).toBe(120);
  });

  it("keeps the earlier record when asked to record a balance that is not a number", () => {
    markCheckoutStarted(100);

    markCheckoutStarted(NaN);

    expect(pendingCheckoutBalance()).toBe(100);
  });

  it("gives nothing once the record is cleared, or when none was made", () => {
    expect(pendingCheckoutBalance()).toBeNull();
    markCheckoutStarted(100);

    clearPendingCheckout();

    expect(pendingCheckoutBalance()).toBeNull();
  });

  it("gives the balance up to 1 ms before the record is 30 minutes old, and nothing from then on", () => {
    markCheckoutStarted(50);

    vi.advanceTimersByTime(30 * MINUTE - 1);
    expect(pendingCheckoutBalance()).toBe(50);

    vi.advanceTimersByTime(1);
    expect(pendingCheckoutBalance()).toBeNull();
  });

  it.each([
    ["no time", { balance: 5 }],
    ["a time that is not a number", { balance: 5, at: "yesterday" }],
    ["a balance that is not a number", { balance: "lots", at: NOW }],
    ["no balance", { at: NOW }]
  ])("gives nothing for a record with %s", (_, record) => {
    sessionStorage.setItem("checkoutBalance", JSON.stringify(record));

    expect(pendingCheckoutBalance()).toBeNull();
  });

  it("gives nothing when the stored record is not readable", () => {
    sessionStorage.setItem("checkoutBalance", "{not json");

    expect(pendingCheckoutBalance()).toBeNull();
  });
});

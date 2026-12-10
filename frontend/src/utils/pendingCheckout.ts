const KEY = "checkoutBalance";
const EXPIRES_AFTER_MS = 30 * 60 * 1000;

/** Remembers the balance a player had when they left for the payment page, so the return can tell if coins arrived. */
export const markCheckoutStarted = (balance: number) => {
  if (!Number.isFinite(balance)) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ balance, at: Date.now() }));
  } catch {
    // Storage is blocked: the return page then has nothing to compare, and shows no toast.
  }
};

/** The balance recorded before checkout, or null when no checkout is waiting or the record is old. */
export const pendingCheckoutBalance = (): number | null => {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY));
    const fresh =
      Number.isFinite(stored?.balance) &&
      Number.isFinite(stored?.at) &&
      Date.now() - stored.at < EXPIRES_AFTER_MS;
    return fresh ? stored.balance : null;
  } catch {
    return null;
  }
};

export const clearPendingCheckout = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
};

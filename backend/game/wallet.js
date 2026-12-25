// @ts-check

/**
 * The coins of an account: `coins.earned` (won in matches) and `coins.bought` (paid for). A server
 * not yet updated still writes the older `currency` field, so it counts too.
 *
 * @typedef {{ coins?: { earned?: number, bought?: number }, currency?: number }} Balances
 */

/**
 * The spendable total of a plain profile object (a lean or driver read).
 * @param {Balances} profile
 */
export const balanceOf = (profile) =>
  (profile.coins?.earned ?? 0) +
  (profile.coins?.bought ?? 0) +
  (profile.currency ?? 0);

/** @param {string} field */
const stored = (field) => ({ $ifNull: [`$${field}`, 0] });

/** The same total as an aggregation expression, for a filter. */
export const BALANCE_EXPR = {
  $add: [stored("coins.earned"), stored("coins.bought"), stored("currency")]
};

/**
 * The two balances with the older `currency` field counted as bought coins: what a write stores,
 * and what a read shows before any write has.
 */
export const FOLDED_COINS = {
  earned: stored("coins.earned"),
  bought: { $add: [stored("coins.bought"), stored("currency")] }
};

/** Stages that move the older `currency` field into the bought coins, within one update. */
export const FOLD_STAGES = [
  { $set: { coins: FOLDED_COINS } },
  { $unset: "currency" }
];

/**
 * Stages that take `price` from the earned coins first, then the bought ones. The caller filters
 * on `BALANCE_EXPR`, so the two together cover the price.
 * @param {number} price
 */
export const spendStages = (price) => [
  ...FOLD_STAGES,
  {
    // One stage, so both amounts are worked out from the balances before it.
    $set: {
      "coins.bought": {
        $subtract: [
          "$coins.bought",
          { $max: [0, { $subtract: [price, "$coins.earned"] }] }
        ]
      },
      "coins.earned": { $max: [0, { $subtract: ["$coins.earned", price] }] }
    }
  }
];

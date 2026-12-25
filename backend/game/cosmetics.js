// @ts-check

/**
 * The cosmetics catalogue: what there is, how it is got and what it costs. A bought item's id is
 * its accepted name in kebab case; an earned one has the unlock id of `progression.js`. `colour`
 * is the aura around a name.
 *
 * @typedef {"frame" | "colour" | "title"} Kind
 * @typedef {object} Item
 * @property {string} id
 * @property {Kind} kind
 * @property {"common" | "uncommon" | "rare" | "legendary" | null} tier only bought items have one
 * @property {"bought" | "level" | "prestige" | "rizzmaster"} source
 * @property {number | null} price in coins; null for an item that cannot be bought
 */

import { PROGRESSION, isTitleLevel } from "./progression.js";

/** @type {readonly Kind[]} */
export const COSMETIC_KINDS = ["frame", "colour", "title"];

/** @type {[NonNullable<Item["tier"]>, number, [string, Kind][]][]} */
const TIERS = [
  [
    "common",
    200,
    [
      ["doomscroll-ring", "frame"],
      ["lowkey-lime", "colour"],
      ["npc", "title"]
    ]
  ],
  [
    "uncommon",
    600,
    [
      ["rizz-glow", "frame"],
      ["sigma-cyan", "colour"],
      ["lowkey-genius", "title"]
    ]
  ],
  [
    "rare",
    1500,
    [
      ["gigachad-gold", "frame"],
      ["aura-orange", "colour"],
      ["main-character", "title"]
    ]
  ],
  [
    "legendary",
    4500,
    [
      ["brainrot-flame", "frame"],
      ["mythic-magenta", "colour"],
      ["final-boss", "title"]
    ]
  ]
];

const LEVEL_ITEMS = /** @type {const} */ ([
  [5, "title"],
  [10, "colour"],
  [20, "frame"],
  [30, "title"],
  [40, "colour"],
  [50, "frame"]
]);

/**
 * @param {string} id
 * @param {Kind} kind
 * @param {"level" | "prestige" | "rizzmaster"} source
 * @returns {Item}
 */
const earned = (id, kind, source) => ({
  id,
  kind,
  tier: null,
  source,
  price: null
});

/** @type {Item[]} */
const ITEMS = [
  ...TIERS.flatMap(([tier, price, sold]) =>
    sold.map(([id, kind]) => ({
      id,
      kind,
      tier,
      source: /** @type {const} */ ("bought"),
      price
    }))
  ),
  ...LEVEL_ITEMS.map(([level, kind]) =>
    earned(`level-${level}`, kind, "level")
  ),
  ...Array.from({ length: PROGRESSION.MAX_PRESTIGE }, (_, at) =>
    earned(`prestige-${at + 1}`, "frame", "prestige")
  )
];

// A Map, so that an id such as "constructor" finds nothing.
const BY_ID = new Map(ITEMS.map((item) => [item.id, item]));

/**
 * The titles of the endless run come by rule: `title-` and the level that gives it.
 * @param {string} id
 */
const isRizzMaster = (id) => {
  const level = /^title-([1-9]\d*)$/.exec(id)?.[1];
  return level !== undefined && isTitleLevel(Number(level));
};

/** @param {string} id */
export const catalogueEntry = (id) =>
  BY_ID.get(id) ??
  (isRizzMaster(id) ? earned(id, "title", "rizzmaster") : undefined);

/**
 * The catalogue as one account sees it: every item, and the Rizz Master titles it was granted.
 * @param {string[]} owned
 */
export const itemsFor = (owned) => [
  ...ITEMS,
  ...owned.filter(isRizzMaster).map(catalogueEntry)
];

/**
 * What an account wears, one id or null per kind.
 * @param {Partial<Record<Kind, string>>} [equipped]
 */
export const equippedSlots = (equipped) =>
  Object.fromEntries(
    COSMETIC_KINDS.map((kind) => [kind, equipped?.[kind] ?? null])
  );

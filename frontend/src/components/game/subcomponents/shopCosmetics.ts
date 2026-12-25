import { auraLook, frameLook, titleLook } from "../../cosmetics/cosmeticLooks";

/** `colour` is the aura around a name. */
export type CosmeticKind = "frame" | "colour" | "title";

export interface CosmeticItem {
  id: string;
  kind: CosmeticKind;
  tier: "common" | "uncommon" | "rare" | "legendary" | null;
  source: "bought" | "level" | "prestige" | "rizzmaster";
  price: number | null;
}

export interface Wardrobe {
  items: CosmeticItem[];
  owned: string[];
  equipped: Record<CosmeticKind, string | null>;
}

export type ItemState =
  | { is: "equipped" | "owned" | "buy" }
  | { is: "short"; missing: number }
  | { is: "locked"; toGo: number | null };

const LOOKS = { frame: frameLook, colour: auraLook, title: titleLook };

export const itemName = ({ id, kind }: CosmeticItem) =>
  LOOKS[kind](id)?.name ?? id;

export const amount = (coins: number) => coins.toLocaleString("en-US");

/** The level that gives a level item, from its id. */
export const levelOf = ({ id }: CosmeticItem) =>
  Number(id.replace("level-", ""));

/** An item not owned is only tried on. */
export const previewLine = (name: string, owned: boolean) =>
  owned ? `${name} on your profile` : `Preview: ${name}`;

/**
 * Why a locked item is locked, in the levels that remain. A level already reached grants nothing
 * later, so then, and while the level is not known, only the level it takes is said.
 */
export const lockedLine = (item: CosmeticItem, toGo: number | null) => {
  if (item.source === "prestige") return "Prestige to unlock";
  return toGo !== null && toGo > 0
    ? `${toGo} ${toGo === 1 ? "level" : "levels"} to go`
    : `Unlocks at level ${levelOf(item)}`;
};

/** The prestige that gives a prestige frame, from its id. */
export const prestigeOf = ({ id, source }: CosmeticItem) =>
  source === "prestige" ? Number(id.replace("prestige-", "")) : undefined;

/** What it takes to earn an item that is not sold. */
export const unlockOf = (item: CosmeticItem) => {
  if (item.source === "level") return `Level ${levelOf(item)}`;
  return item.source === "prestige" ? `Prestige ${prestigeOf(item)}` : "";
};

/** What a player can do with an item; `level` is left out while it is not known. */
export function itemState(
  item: CosmeticItem,
  { owned, equipped }: Wardrobe,
  coins: number,
  level?: number
): ItemState {
  if (equipped[item.kind] === item.id) return { is: "equipped" };
  if (owned.includes(item.id)) return { is: "owned" };
  if (item.price === null) {
    const toGo =
      item.source === "level" && level ? levelOf(item) - level : null;
    return { is: "locked", toGo };
  }
  return coins < item.price
    ? { is: "short", missing: item.price - coins }
    : { is: "buy" };
}

const TIERS = [
  ["common", "Common"],
  ["uncommon", "Uncommon"],
  ["rare", "Rare"],
  ["legendary", "Legendary"]
] as const;

interface Section {
  heading: string;
  note: string;
  /** The note is a price in coins. */
  priced: boolean;
  items: CosmeticItem[];
}

/** What the Shop lists: a section per price tier, then what levels give. */
export function shopSections(items: CosmeticItem[]): Section[] {
  const tiers = TIERS.map(([tier, heading]) => {
    const inTier = items.filter((item) => item.tier === tier);
    const price = inTier[0]?.price ?? 0;
    return {
      heading,
      note: `${amount(price)} each`,
      priced: true,
      items: inTier
    };
  });
  const byLevel = {
    heading: "Earned by level",
    note: "Not for sale",
    priced: false,
    items: items.filter((item) => item.source === "level")
  };
  return [...tiers, byLevel].filter((section) => section.items.length > 0);
}

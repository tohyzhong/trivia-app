// The server's catalogue and the screen's look table must list the same items under one set of
// names: a screen shows the name and a screen reader says it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AURA_LOOKS } from "../../src/components/cosmetics/auraLooks";
import {
  FRAME_LOOKS,
  auraLook,
  frameLook,
  titleLook
} from "../../src/components/cosmetics/cosmeticLooks";
import { BOUGHT_AND_LEVEL_TITLES } from "../../src/components/cosmetics/crestLooks";

// The accepted item list: the names the owner approved, by catalogue id.
const ACCEPTED = {
  frame: {
    "doomscroll-ring": "Doomscroll Ring",
    "rizz-glow": "Rizz Glow",
    "gigachad-gold": "Gigachad Gold",
    "brainrot-flame": "Brainrot Flame",
    "level-20": "Streak Ring",
    "level-50": "Fifty Halo",
    "prestige-1": "Ring of Rizz",
    "prestige-2": "Double Rizz",
    "prestige-3": "Dashed Dreams",
    "prestige-4": "Boxed Aura",
    "prestige-5": "Hex Appeal",
    "prestige-6": "Octo-Rizz",
    "prestige-7": "Diamond Hands",
    "prestige-8": "Shield of Sigma",
    "prestige-9": "Aura Bloom",
    "prestige-10": "Crown Jewel"
  },
  colour: {
    "lowkey-lime": "Lowkey Lime",
    "sigma-cyan": "Sigma Cyan",
    "aura-orange": "Aura Orange",
    "mythic-magenta": "Mythic Magenta",
    "level-10": "Pocket Change",
    "level-40": "Aura Violet"
  },
  title: {
    npc: "NPC",
    "lowkey-genius": "Lowkey Genius",
    "main-character": "Main Character",
    "final-boss": "Final Boss",
    "level-5": "Fresh Spawn",
    "level-30": "Grind Mode"
  }
};

const TABLES = {
  frame: [FRAME_LOOKS, frameLook],
  colour: [AURA_LOOKS, auraLook],
  title: [BOUGHT_AND_LEVEL_TITLES, titleLook]
};

const server = () => import("../../../backend/game/cosmetics.js");

const kebab = (name) => name.toLowerCase().replaceAll(" ", "-");

describe("the catalogue and the look table", () => {
  it.each(["frame", "colour", "title"])(
    "list the same %s ids, and no other",
    async (kind) => {
      const { itemsFor } = await server();
      const sold = itemsFor([])
        .filter((item) => item.kind === kind)
        .map((item) => item.id);

      expect(sold.sort()).toEqual(Object.keys(ACCEPTED[kind]).sort());
      expect(Object.keys(TABLES[kind][0]).sort()).toEqual(sold);
    }
  );

  it.each(["frame", "colour", "title"])(
    "call every %s by its accepted name",
    (kind) => {
      const look = TABLES[kind][1];
      const named = Object.keys(ACCEPTED[kind]).map((id) => [
        id,
        look(id)?.name
      ]);

      expect(Object.fromEntries(named)).toEqual(ACCEPTED[kind]);
    }
  );

  it("give each bought item its name in kebab case as its id", async () => {
    const { itemsFor } = await server();
    const bought = itemsFor([]).filter((item) => item.source === "bought");

    expect(bought).toHaveLength(12);
    for (const { id, kind } of bought)
      expect(kebab(TABLES[kind][1](id).name)).toBe(id);
  });

  it("know the titles the endless run gives by rule", async () => {
    const { catalogueEntry } = await server();

    expect(catalogueEntry("title-300")).toMatchObject({ kind: "title" });
    expect(titleLook("title-300").name).toBe("Rizz Master 300");
  });
});

describe("scoring", () => {
  it("reads nothing that a player wears", () => {
    const rules = readFileSync(
      path.join(__dirname, "../../../backend/game/rules.js"),
      "utf8"
    );

    expect(rules).toContain("export");
    expect(rules).not.toMatch(/cosmetic|equipped/i);
  });
});

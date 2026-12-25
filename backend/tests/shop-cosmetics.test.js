import { beforeEach, describe, expect, it } from "vitest";
import Profile from "../models/Profile.js";
import { request } from "./helpers/testApp.js";
import { post, stored, userWith } from "./helpers/cosmetics.js";
import { guestSession } from "./helpers/users.js";

const cosmetics = (player) =>
  request.get("/api/shop/cosmetics").set("Cookie", player.cookie);

const bought = (id, kind, tier, price) => ({
  id,
  kind,
  tier,
  source: "bought",
  price
});
const earned = (source) => (id, kind) => ({
  id,
  kind,
  tier: null,
  source,
  price: null
});
const byLevel = earned("level");
const byPrestige = earned("prestige");

// The accepted item list: four price tiers, one frame, aura (`colour`) and title in each, then
// what only a level or a prestige gives.
const CATALOGUE = [
  bought("doomscroll-ring", "frame", "common", 200),
  bought("lowkey-lime", "colour", "common", 200),
  bought("npc", "title", "common", 200),
  bought("rizz-glow", "frame", "uncommon", 600),
  bought("sigma-cyan", "colour", "uncommon", 600),
  bought("lowkey-genius", "title", "uncommon", 600),
  bought("gigachad-gold", "frame", "rare", 1500),
  bought("aura-orange", "colour", "rare", 1500),
  bought("main-character", "title", "rare", 1500),
  bought("brainrot-flame", "frame", "legendary", 4500),
  bought("mythic-magenta", "colour", "legendary", 4500),
  bought("final-boss", "title", "legendary", 4500),
  byLevel("level-5", "title"),
  byLevel("level-10", "colour"),
  byLevel("level-20", "frame"),
  byLevel("level-30", "title"),
  byLevel("level-40", "colour"),
  byLevel("level-50", "frame"),
  ...Array.from({ length: 10 }, (_, i) =>
    byPrestige(`prestige-${i + 1}`, "frame")
  )
];

const NOTHING_EQUIPPED = { frame: null, colour: null, title: null };

let player;
beforeEach(async () => {
  player = await userWith("collector", { coins: { earned: 0, bought: 0 } });
});

describe("GET /api/shop/cosmetics", () => {
  it("lists the whole catalogue with nothing owned or equipped", async () => {
    const res = await cosmetics(player);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: CATALOGUE,
      owned: [],
      equipped: NOTHING_EQUIPPED,
      currency: 0
    });
  });

  it("says what the account holds: earned, bought and the older coins field", async () => {
    // Past the model, which no longer declares the older field and would drop it.
    await Profile.collection.updateOne(
      { username: player.username },
      { $set: { "coins.earned": 30, "coins.bought": 20, currency: 5 } }
    );

    const res = await cosmetics(player);

    expect(res.body.currency).toBe(55);
  });

  it("adds a granted Rizz Master title to the list and shows what is worn", async () => {
    await Profile.updateOne(
      { username: player.username },
      {
        cosmetics: {
          owned: ["level-20", "title-200"],
          equipped: { frame: "level-20" }
        }
      }
    );

    const res = await cosmetics(player);

    expect(res.body.items).toEqual([
      ...CATALOGUE,
      {
        id: "title-200",
        kind: "title",
        tier: null,
        source: "rizzmaster",
        price: null
      }
    ]);
    expect(res.body.owned).toEqual(["level-20", "title-200"]);
    expect(res.body.equipped).toEqual({
      ...NOTHING_EQUIPPED,
      frame: "level-20"
    });
  });
});

const equip = (player, kind, id) =>
  post(player, "equip-cosmetic", { kind, id });

const worn = async (player) =>
  (await Profile.findOne({ username: player.username }).lean()).cosmetics
    ?.equipped ?? {};

const wardrobe = () =>
  userWith("dresser", {
    coins: { earned: 70, bought: 30 },
    cosmetics: {
      owned: ["doomscroll-ring", "lowkey-lime", "title-100"]
    }
  });

describe("POST /api/shop/equip-cosmetic", () => {
  it("puts an owned item in the slot of its kind, at no cost", async () => {
    const player = await wardrobe();

    const framed = await equip(player, "frame", "doomscroll-ring");
    const titled = await equip(player, "title", "title-100");

    expect(framed.status).toBe(200);
    expect(framed.body).toEqual({
      equipped: { ...NOTHING_EQUIPPED, frame: "doomscroll-ring" }
    });
    expect(titled.body.equipped).toEqual({
      frame: "doomscroll-ring",
      colour: null,
      title: "title-100"
    });
    expect(await worn(player)).toEqual({
      frame: "doomscroll-ring",
      title: "title-100"
    });
    expect(await stored(player)).toMatchObject({
      coins: { earned: 70, bought: 30 }
    });
  });

  it("empties only the slot sent as null", async () => {
    const player = await wardrobe();
    await equip(player, "frame", "doomscroll-ring");
    await equip(player, "colour", "lowkey-lime");

    const res = await equip(player, "frame", null);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      equipped: { ...NOTHING_EQUIPPED, colour: "lowkey-lime" }
    });
    expect(await worn(player)).toEqual({ colour: "lowkey-lime" });
  });

  it.each([
    ["frame", "rizz-glow"],
    ["title", "title-200"],
    ["frame", "no-such-item"],
    ["frame", "constructor"]
  ])("refuses a %s not owned: %s", async (kind, id) => {
    const player = await wardrobe();

    const res = await equip(player, kind, id);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Not owned." });
    expect(await worn(player)).toEqual({});
  });

  it("refuses a frame sent as an aura", async () => {
    const player = await wardrobe();

    const res = await equip(player, "colour", "doomscroll-ring");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Wrong kind of item." });
    expect(await worn(player)).toEqual({});
  });

  it.each([
    { kind: "badge", id: null },
    { kind: "frame.x", id: "doomscroll-ring" },
    { kind: "__proto__", id: null },
    { kind: "frame" },
    { kind: "frame", id: "x".repeat(41) },
    { kind: "frame", id: null, extra: 1 }
  ])("refuses the body %j", async (body) => {
    const player = await wardrobe();

    const res = await post(player, "equip-cosmetic", body);

    expect(res.status).toBe(400);
    expect(await worn(player)).toEqual({});
  });
});

describe("cosmetics need a verified account that is not game-banned", () => {
  const ROUTES = [
    ["get", "cosmetics", undefined],
    ["post", "buy-cosmetic", { id: "npc" }],
    ["post", "equip-cosmetic", { kind: "frame", id: "doomscroll-ring" }]
  ];
  const send = (cookie, [method, path, body]) =>
    request[method](`/api/shop/${path}`).set("Cookie", cookie).send(body);

  it.each([{ verified: false }, { gameBan: true }])(
    "answers 403 to all three routes and changes nothing: %j",
    async (flags) => {
      const refused = await userWith(
        "refused",
        {
          coins: { earned: 5000, bought: 0 },
          cosmetics: { owned: ["doomscroll-ring"] }
        },
        flags
      );

      for (const route of ROUTES)
        expect((await send(refused.cookie, route)).status).toBe(403);

      expect(await stored(refused)).toMatchObject({
        coins: { earned: 5000, bought: 0 },
        owned: ["doomscroll-ring"]
      });
      expect(await worn(refused)).toEqual({});
    }
  );

  it("takes no guest session on any of the three routes", async () => {
    const guest = await guestSession(request);

    for (const route of ROUTES)
      expect((await send(guest.cookie, route)).status).toBe(401);
  });
});

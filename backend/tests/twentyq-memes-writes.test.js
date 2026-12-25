import { beforeAll, describe, expect, it } from "vitest";
import TwentyQMeme from "../models/TwentyQMeme.js";
import { concurrently } from "./helpers/concurrently.js";
import {
  DESCRIPTION,
  added,
  aliases,
  as,
  auditRows,
  change,
  create,
  found
} from "./helpers/twentyqMemes.js";
import { fixtures } from "./helpers/users.js";

// Clashing names are refused by a unique index, which has to exist before the first write.
beforeAll(() => TwentyQMeme.init());

const taken = (text, holder) =>
  `"${text}" is already taken by the meme "${holder}".`;
const counts = async () => [
  await TwentyQMeme.countDocuments(),
  (await auditRows()).length
];
const named = (name, aliases = []) => create({ name, aliases });

describe("one guess, one meme", () => {
  it.each([
    ["without its space", "Grumpy Cat", "GrumpyCat"],
    ["in other capitals and spacing", "Grumpy Cat", "GRUMPY   cat!"],
    ["without its accent", "Pokémon", "pokemon"],
    ["of symbols only", "🗿", "🗿"]
  ])("refuses a name again %s", async (_case, first, second) => {
    await named(first);

    const res = await named(second);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(taken(second, first));
    expect(await counts()).toEqual([1, 1]);
  });

  it.each([
    [
      "an alias that is another meme's name",
      "Keyboard Cat",
      ["Grumpycat"],
      "Grumpycat"
    ],
    ["a name that is another meme's alias", "TardarSauce", [], "TardarSauce"],
    [
      "an alias that is another meme's alias",
      "Keyboard Cat",
      ["Grumpy-Kitty"],
      "Grumpy-Kitty"
    ]
  ])("refuses %s", async (_case, name, aliases, clash) => {
    await create();

    const res = await named(name, aliases);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(taken(clash, "Grumpy Cat"));
    expect(await counts()).toEqual([1, 1]);
  });

  it.each([
    ["an alias that repeats its name", ["GrumpyCat"], "GrumpyCat"],
    [
      "two aliases that read alike",
      ["tardar sauce", "Tardar-Sauce"],
      "Tardar-Sauce"
    ]
  ])("refuses %s", async (_case, aliases, repeated) => {
    const res = await create({ aliases });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(
      `"${repeated}" repeats another name or alias of this meme.`
    );
    expect(await counts()).toEqual([0, 0]);
  });

  it.each([
    ["one name", ["Grumpy Cat"], ["GrumpyCat"]],
    ["a name and an alias", ["Keyboard Cat", ["rick roll"]], ["Rickroll"]]
  ])("lets only one of two writes at once have %s", async (_case, ...memes) => {
    const replies = await concurrently(2, (i) => named(...memes[i]));

    expect(replies.map((res) => res.status).sort()).toEqual([201, 400]);
    expect(replies.find((res) => res.status === 400).body.message).toContain(
      "is already taken by the meme"
    );
    expect(await counts()).toEqual([1, 1]);
  });

  it("takes two different names of symbols only", async () => {
    await named("🗿");

    expect((await named("💀")).status).toBe(201);
  });
});

const updates = async () =>
  (await auditRows()).filter((row) => row.action === "meme_update");

describe("a save over someone else's change", () => {
  const STALE =
    "This meme was changed by someone else. Reload it and try again.";

  it("is refused, so a meme a colleague pulled stays pulled", async () => {
    const meme = await added();
    await change(meme, { approved: false });

    const res = await change(meme, { description: "d".repeat(60) });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(STALE);
    expect(await found(meme._id)).toMatchObject({
      approved: false,
      description: DESCRIPTION,
      __v: 1
    });
    expect(await updates()).toHaveLength(1);
  });

  it("takes a save of a meme as the list gave it", async () => {
    await create();
    const {
      body: {
        memes: [listed]
      }
    } = await as(fixtures.admin, "get");

    const res = await change(listed, { name: "Tardar" });

    expect(res.status).toBe(200);
    expect(listed).toMatchObject({ __v: 0 });
    expect(listed).not.toHaveProperty("keys");
  });

  it("takes each save made from the one before", async () => {
    const meme = await added();
    const first = await change(meme, { name: "Tardar" });

    const second = await change(first.body.meme, { name: "Grumpy" });

    expect(second.status).toBe(200);
    expect(second.body.meme.__v).toBe(2);
  });

  it("lets only one of two saves at once through", async () => {
    const meme = await added();

    const replies = await concurrently(2, (i) =>
      change(meme, { name: `Cat ${i}` })
    );

    expect(replies.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await updates()).toHaveLength(1);
  });

  it.each([
    ["no stamp", undefined],
    ["a stamp that is no count", "0"]
  ])("refuses a save with %s", async (_case, stamp) => {
    const meme = await added();

    expect((await change(meme, { __v: stamp })).status).toBe(400);
    expect(await updates()).toEqual([]);
  });
});

describe("a delete over someone else's change", () => {
  const remove = (meme, sent = { __v: meme.__v }) =>
    as(fixtures.admin, "delete", `/${meme._id}`).send(sent);

  it("is refused, so an edit nobody saw is kept", async () => {
    const meme = await added();
    await change(meme, { name: "Tardar" });

    const res = await remove(meme);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(
      "This meme was changed by someone else. Reload it and try again."
    );
    expect(await found(meme._id)).toMatchObject({ name: "Tardar" });
    expect((await auditRows()).map((row) => row.action)).not.toContain(
      "meme_delete"
    );
  });

  it("refuses a delete with no stamp", async () => {
    const meme = await added();

    expect((await remove(meme, {})).status).toBe(400);
    expect(await found(meme._id)).not.toBeNull();
  });
});

describe("the reply to a write", () => {
  it("holds the meme as the list gives it, without its comparison keys", async () => {
    const created = await create();
    const saved = await change(created.body.meme, { name: "Tardar" });

    for (const { body } of [created, saved]) {
      expect(body.meme).toMatchObject({ _id: expect.any(String) });
      expect(body.meme).not.toHaveProperty("keys");
    }
    expect(saved.body.meme.__v).toBe(1);
  });
});

describe("a description that gives the meme away", () => {
  const telling = (text) => `${DESCRIPTION} People call it ${text} online.`;
  const refusal = (text) =>
    `The description contains "${text}". Describe the meme without its name or aliases.`;

  it.each([
    ["its name", "Grumpy Cat", "Grumpy Cat"],
    ["its name in other spacing and case", "GRUMPY-cat", "Grumpy Cat"],
    ["an alias run together", "tardarsauce", "tardar sauce"]
  ])("is refused when it holds %s", async (_case, written, told) => {
    const res = await create({ description: telling(written) });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(refusal(told));
    expect(await counts()).toEqual([0, 0]);
  });

  it("is refused for a name of symbols only", async () => {
    const res = await create({
      name: "🗿",
      aliases: [],
      description: telling("🗿")
    });

    expect(res.body.message).toBe(refusal("🗿"));
  });

  it("is refused on an edit, of a meme stored that way too", async () => {
    const meme = await added();
    // Stored before the rule, or past the route: an edit has to mend it.
    await TwentyQMeme.updateOne(
      { _id: meme._id },
      { $set: { description: telling("Grumpy Cat") } }
    );

    const res = await change(meme, { description: telling("Grumpy Cat") });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(refusal("Grumpy Cat"));
    expect((await change(meme)).status).toBe(200);
  });
});

describe("an alias with a comma", () => {
  it("is refused: the editor splits the aliases on commas", async () => {
    const res = await create({ aliases: ["me, an intellectual"] });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("An alias cannot contain a comma.");
    expect(await TwentyQMeme.countDocuments()).toBe(0);
  });
});

describe("the stored model", () => {
  const good = {
    name: "Grumpy Cat",
    keys: ["grumpycat"],
    aliases: [],
    description: "d".repeat(50)
  };

  it.each([
    ["a name of 61 characters", { name: "n".repeat(61) }],
    ["an alias of 61 characters", { aliases: ["a".repeat(61)] }],
    ["11 aliases", { aliases: aliases(11) }],
    ["a description of 49 characters", { description: "d".repeat(49) }],
    ["a description of 1,501 characters", { description: "d".repeat(1501) }]
  ])("refuses %s, added or changed", async (_case, extra) => {
    const refused = /validation failed/i;
    await expect(TwentyQMeme.create({ ...good, ...extra })).rejects.toThrow(
      refused
    );
    const { _id } = await TwentyQMeme.create(good);

    await expect(TwentyQMeme.updateOne({ _id }, extra)).rejects.toThrow(
      refused
    );
    await expect(TwentyQMeme.findByIdAndUpdate(_id, extra)).rejects.toThrow(
      refused
    );
    expect(await found(_id)).toMatchObject(good);
  });
});

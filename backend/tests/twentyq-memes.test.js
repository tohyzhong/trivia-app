import { beforeAll, describe, expect, it } from "vitest";
import TwentyQMeme from "../models/TwentyQMeme.js";
import { signLink } from "../utils/links.js";
import { request } from "./helpers/testApp.js";
import {
  DESCRIPTION,
  added,
  aliases,
  as,
  auditRows,
  body,
  create,
  found
} from "./helpers/twentyqMemes.js";
import { createUser, fixtures } from "./helpers/users.js";

// The duplicate name is refused by a unique index, which has to exist before the first write.
beforeAll(() => TwentyQMeme.init());

describe("adding a meme", () => {
  it("stores it approved under the staff member, with an audit row", async () => {
    const res = await create({ name: "  Grumpy Cat " });

    expect(res.status).toBe(201);
    const stored = await TwentyQMeme.findById(res.body.meme._id).lean();
    expect(stored).toMatchObject({
      name: "Grumpy Cat",
      aliases: ["grumpy kitty", "tardar sauce"],
      description: DESCRIPTION,
      approved: true,
      createdBy: "admin"
    });
    expect(await auditRows()).toMatchObject([
      {
        action: "meme_create",
        actor: "admin",
        target: `meme:${res.body.meme._id}`,
        detail: "Grumpy Cat"
      }
    ]);
  });
});

describe("who may reach the list", () => {
  it.each([
    ["a player", fixtures.basic, 403],
    ["a signed-out visitor", { cookie: "" }, 401]
  ])("refuses %s and writes nothing", async (_who, user, status) => {
    const res = await as(user, "post").send(body());

    expect(res.status).toBe(status);
    expect(await TwentyQMeme.countDocuments()).toBe(0);
    expect(await auditRows()).toEqual([]);
  });
});

describe("the limits of a meme", () => {
  it.each([
    ["no name", { name: "   " }],
    ["a name of 61 characters", { name: "n".repeat(61) }],
    ["11 aliases", { aliases: aliases(11) }],
    ["an empty alias", { aliases: [" "] }],
    ["an alias of 61 characters", { aliases: ["a".repeat(61)] }],
    ["a description of 49 characters", { description: "d".repeat(49) }],
    ["a description of 1,501 characters", { description: "d".repeat(1501) }],
    ["a null character", { name: "Grumpy\u0000Cat" }],
    ["an approval of its own", { approved: false }]
  ])("refuses %s and writes nothing", async (_case, extra) => {
    const res = await create(extra);

    expect(res.status).toBe(400);
    expect(res.body.message).toEqual(expect.any(String));
    expect(await TwentyQMeme.countDocuments()).toBe(0);
    expect(await auditRows()).toEqual([]);
  });

  it.each([
    ["the shortest", { name: "a", aliases: [], description: "d".repeat(50) }],
    [
      "the longest",
      {
        name: "n".repeat(60),
        aliases: [...aliases(9), "a".repeat(60)],
        description: "d".repeat(1500)
      }
    ]
  ])("takes %s of each", async (_case, extra) => {
    expect((await create(extra)).status).toBe(201);
  });
});

// Stored directly: these tests are about reading.
const seed = (names) =>
  TwentyQMeme.insertMany(
    names.map((name) => ({
      name,
      keys: [name.toLowerCase().replaceAll(" ", "")],
      aliases: [],
      description: DESCRIPTION
    }))
  );
const list = (query = "", user = fixtures.admin) => as(user, "get", query);
const namesOf = (res) => res.body.memes.map((meme) => meme.name);

describe("the list of memes", () => {
  it("gives staff every field, by name", async () => {
    await seed(["Rickroll", "Gigachad"]);

    const res = await list();

    expect(res.status).toBe(200);
    expect(namesOf(res)).toEqual(["Gigachad", "Rickroll"]);
    expect(res.body).toMatchObject({ page: 1, pages: 1, total: 2 });
    expect(res.body.memes[0]).toMatchObject({
      _id: expect.any(String),
      aliases: [],
      description: DESCRIPTION,
      approved: true
    });
  });

  it("gives a player nothing", async () => {
    await seed(["Gigachad"]);

    const res = await list("", fixtures.basic);

    expect(res.status).toBe(403);
    expect(res.text).not.toContain("permanent frown");
  });

  it.each([
    ["part of a name in any case", "cAt", ["Grumpy Cat", "Keyboard Cat"]],
    ["part of an alias", "tardar", ["Grumpy Cat"]],
    ["pattern characters as text", "(.*", []]
  ])("searches by %s", async (_case, q, found) => {
    await seed(["Keyboard Cat", "Rickroll"]);
    await create();

    const res = await list(`?q=${encodeURIComponent(q)}`);

    expect(res.status).toBe(200);
    expect(namesOf(res)).toEqual(found);
  });

  it("holds 50 memes a page", async () => {
    await seed(Array.from({ length: 51 }, (_, i) => `Meme ${i + 10}`));

    const [first, second] = await Promise.all([list(), list("?page=2")]);

    expect(first.body).toMatchObject({ page: 1, pages: 2, total: 51 });
    expect(first.body.memes).toHaveLength(50);
    expect(namesOf(second)).toEqual(["Meme 60"]);
  });

  it.each(["?page=0", "?page=x", "?q=%00", `?q=${"a".repeat(61)}`, "?all=1"])(
    "refuses %s",
    async (query) => {
      expect((await list(query)).status).toBe(400);
    }
  );
});

const actions = async () => (await auditRows()).map((row) => row.action).sort();

describe("changing a meme", () => {
  const change = (id, extra, user = fixtures.admin) =>
    as(user, "put", `/${id}`).send(body({ approved: true, __v: 0, ...extra }));

  it("replaces its fields, keeps who added it and leaves an audit row", async () => {
    const { _id } = await added();

    const res = await change(
      _id,
      { name: "Tardar Sauce", aliases: [], approved: false },
      fixtures.superadmin
    );

    expect(res.status).toBe(200);
    expect(res.body.meme).toMatchObject({ approved: false });
    expect(await found(_id)).toMatchObject({
      name: "Tardar Sauce",
      keys: ["tardarsauce"],
      aliases: [],
      approved: false,
      createdBy: "admin"
    });
    expect(await auditRows()).toContainEqual(
      expect.objectContaining({
        action: "meme_update",
        actor: "superadmin",
        target: `meme:${_id}`,
        detail: "Tardar Sauce"
      })
    );
  });

  it("keeps its own name", async () => {
    const { _id } = await added();

    expect((await change(_id, { name: "GRUMPY CAT" })).status).toBe(200);
  });

  it.each([
    ["another meme's name", { name: "rickroll!" }],
    ["another meme's alias", { aliases: ["Rick-Astley"] }],
    ["a description of 49 characters", { description: "d".repeat(49) }],
    ["no approval given", { approved: undefined }]
  ])("refuses %s and writes nothing", async (_case, extra) => {
    await create({ name: "Rickroll", aliases: ["rick astley"] });
    const { _id } = await added();
    const before = await found(_id);

    expect((await change(_id, extra)).status).toBe(400);
    expect(await found(_id)).toEqual(before);
    expect(await actions()).toEqual(["meme_create", "meme_create"]);
  });

  it("refuses a player", async () => {
    const { _id } = await added();

    const res = await change(_id, { approved: false }, fixtures.basic);

    expect(res.status).toBe(403);
    expect((await found(_id)).approved).toBe(true);
  });

  it.each([
    ["an id no meme has", "000000000000000000000000", 404],
    ["a broken id", "nonsense", 400]
  ])("answers %s without a row", async (_case, id, status) => {
    expect((await change(id)).status).toBe(status);
    expect(await auditRows()).toEqual([]);
  });
});

describe("deleting a meme", () => {
  const remove = (id, user = fixtures.admin) =>
    as(user, "delete", `/${id}`).send({ __v: 0 });

  it("removes it and leaves an audit row", async () => {
    const { _id } = await added();

    expect((await remove(_id)).status).toBe(200);
    expect(await TwentyQMeme.countDocuments()).toBe(0);
    expect(await auditRows()).toContainEqual(
      expect.objectContaining({
        action: "meme_delete",
        target: `meme:${_id}`,
        detail: "Grumpy Cat"
      })
    );
  });

  it("refuses a player", async () => {
    const { _id } = await added();

    expect((await remove(_id, fixtures.basic)).status).toBe(403);
    expect(await TwentyQMeme.countDocuments()).toBe(1);
  });

  it.each([
    ["an id no meme has", "000000000000000000000000", 404],
    ["a broken id", "nonsense", 400]
  ])("answers %s without a row", async (_case, id, status) => {
    expect((await remove(id)).status).toBe(status);
    expect(await auditRows()).toEqual([]);
  });
});

describe("a staff member who deletes their account", () => {
  it("is no longer named on the memes they added", async () => {
    const leaver = await createUser({ role: "admin" });
    const theirs = await as(leaver, "post").send(
      body({ name: "Gigachad", aliases: [] })
    );
    const others = await added();

    const res = await request.post("/api/settings/verify-action").send({
      action: "delete-account",
      token: signLink(
        "delete-account",
        { sub: leaver.id, email: leaver.email },
        "1h"
      )
    });

    expect(res.status).toBe(200);
    expect(await found(theirs.body.meme._id)).not.toHaveProperty("createdBy");
    expect(await found(others._id)).toMatchObject({ createdBy: "admin" });
  });
});

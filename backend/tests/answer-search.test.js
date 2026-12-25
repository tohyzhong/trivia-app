import { beforeEach, describe, expect, it, vi } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { backfillAnswerNames, buildAnswerNames } from "../game/answerNames.js";
import AnswerName from "../models/AnswerName.js";
import { SEEDED_PICTURE, storedPicture } from "./helpers/pictures.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

beforeEach(() => storedPicture());

const image = SEEDED_PICTURE;

const store = (names, extra = {}) =>
  KnowledgeQuestion.insertMany(
    names.map((correctOption) => ({
      question: image,
      correctOption,
      difficulty: 1,
      ...extra
    }))
  );

const search = (q, cookie = fixtures.basic.cookie) =>
  request.get("/api/knowledgelobby/search").set("Cookie", cookie).query({ q });

const namesIn = async () => (await AnswerName.find().lean()).map((n) => n.name);

describe("answer search", () => {
  it("ranks the exact name, then name prefixes, then word prefixes, then by how often a name is used", async () => {
    await store(["Man", "Manchester", "Iron Man", "Iron Man", "Spider-Man"]);
    await store(["Manhattan", "Manhattan", "Manhattan"]);
    await buildAnswerNames();

    const res = await search("man");

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      "Man",
      "Manhattan",
      "Manchester",
      "Iron Man",
      "Spider-Man"
    ]);
  });

  it("never suggests a name none of whose words starts with what was typed", async () => {
    // "Brr Brr Patapim" has a word before "corr" and a word after it in alphabetical order, yet none starts with it
    await store(["Brr Brr Patapim", "Correct Answer", "Doge"]);
    await buildAnswerNames();

    expect((await search("corr")).body).toEqual(["Correct Answer"]);
    expect((await search("zz")).body).toEqual([]);
  });

  it("answers plain names only, never a count or a flag", async () => {
    await store(["Paris", "Parish"]);
    await buildAnswerNames();

    const res = await search("pari");

    expect(res.body).toHaveLength(2);
    expect(res.body.every((name) => typeof name === "string")).toBe(true);
  });

  it("answers at most 8 names", async () => {
    await store(Array.from({ length: 12 }, (_, i) => `Abba ${i}`));
    await buildAnswerNames();

    expect((await search("abba")).body).toHaveLength(8);
  });

  it("answers nothing under 2 normalised characters", async () => {
    await store(["Alpha", "A1"]);
    await buildAnswerNames();

    for (const q of ["a", " a ", "!!", "é", ""])
      expect((await search(q)).body).toEqual([]);
    expect((await search("a1")).body).toEqual(["A1"]);
  });

  it("matches case, accents and punctuation like an answer does", async () => {
    await store(["Café Olé", "O'Brien"]);
    await buildAnswerNames();

    expect((await search("CAFE")).body).toEqual(["Café Olé"]);
    expect((await search("ole")).body).toEqual(["Café Olé"]);
    expect((await search("o brien")).body).toEqual(["O'Brien"]);
  });

  it("finds a name from any of its later words, several words at a time", async () => {
    await store(["The Lord of the Rings"]);
    await buildAnswerNames();

    expect((await search("of the")).body).toEqual(["The Lord of the Rings"]);
    expect((await search("rin")).body).toEqual(["The Lord of the Rings"]);
  });

  it("treats regex characters as plain text", async () => {
    await store(["Paris", "(ab)"]);
    await buildAnswerNames();

    expect((await search("(")).status).toBe(200);
    expect((await search(".*")).body).toEqual([]);
    expect((await search("(ab")).body).toEqual(["(ab)"]);
  });

  it("ignores questions that are not approved, and counts one without the field as approved", async () => {
    await store(["Waiting Answer"], { approved: false });
    await KnowledgeQuestion.collection.insertOne({
      question: image,
      correctOption: "Older Answer",
      difficulty: 1
    });
    await buildAnswerNames();

    expect((await search("wait")).body).toEqual([]);
    expect((await search("older")).body).toEqual(["Older Answer"]);
  });

  it("finds a name that continues with a character outside the Basic Multilingual Plane", async () => {
    const rare = `Ab${String.fromCodePoint(0x20000)}`;
    await store([rare]);
    await buildAnswerNames();

    expect((await search("ab")).body).toEqual([rare]);
  });

  it("suggests an answer stored as a number", async () => {
    await KnowledgeQuestion.collection.insertOne({
      question: image,
      correctOption: 1984,
      difficulty: 1
    });
    await buildAnswerNames();

    expect((await search("19")).body).toEqual(["1984"]);
  });

  it("rejects a repeated or oversized query", async () => {
    const get = (query) =>
      request
        .get("/api/knowledgelobby/search")
        .set("Cookie", fixtures.basic.cookie)
        .query(query);

    expect((await get("q=ab&q=cd")).status).toBe(400);
    expect((await get({ q: "a".repeat(101) })).status).toBe(400);
    expect((await get({ query: "ab" })).status).toBe(400);
  });

  it("needs a session", async () => {
    expect((await request.get("/api/knowledgelobby/search?q=ab")).status).toBe(
      401
    );
  });

  it("allows 120 searches a minute for each player", async () => {
    for (let i = 0; i < 120; i++) expect((await search("ab")).status).toBe(200);

    const refused = await search("ab");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers["retry-after"])).toBeGreaterThan(0);
    expect((await search("ab", fixtures.admin.cookie)).status).toBe(200);
  });
});

describe("answer names", () => {
  it("are built once per name however often it is a question's answer, and rebuilding changes nothing", async () => {
    await store(["Paris", "paris", "PARIS!", "Rome"]);

    const stored = () =>
      AnswerName.find({}, { _id: 0, __v: 0 }).sort({ norm: 1 }).lean();
    await buildAnswerNames();
    const first = await stored();
    await buildAnswerNames();

    expect(await stored()).toEqual(first);
    expect(first.map(({ norm, count }) => [norm, count])).toEqual([
      ["paris", 3],
      ["rome", 1]
    ]);
  });

  it("keep the previous set when a rebuild fails part way, and a later rebuild succeeds", async () => {
    await store(["Old"]);
    await buildAnswerNames();
    async function* dying() {
      yield "New";
      throw new Error("cursor lost");
    }

    await expect(buildAnswerNames(dying())).rejects.toThrow("cursor lost");
    expect(await namesIn()).toEqual(["Old"]);

    await store(["Newer"]);
    await buildAnswerNames();
    expect((await namesIn()).sort()).toEqual(["Newer", "Old"]);
  });

  it("backfill fills an empty collection and leaves a filled one alone", async () => {
    await store(["Paris"]);
    await backfillAnswerNames();
    expect(await namesIn()).toEqual(["Paris"]);

    await store(["Rome"]);
    await backfillAnswerNames();
    expect(await namesIn()).toEqual(["Paris"]);
  });

  it("follow approval, an edit of the answer and deletion of a question", async () => {
    const [waiting] = await store(["Success Kid"], {
      approved: false,
      createdBy: "basic_user"
    });
    const [twin] = await store(["success kid"]);
    await buildAnswerNames();
    expect(await namesIn()).toEqual(["success kid"]);

    await request
      .put(`/api/questions/approve-knowledge/${waiting._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 2 });
    expect((await AnswerName.findOne({ norm: "success kid" })).count).toBe(2);

    await request
      .put(`/api/questions/update-knowledge/${waiting._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ question: image, correctOption: "Doge", difficulty: 2 });
    expect((await AnswerName.findOne({ norm: "success kid" })).count).toBe(1);
    expect((await AnswerName.findOne({ norm: "doge" })).count).toBe(1);

    for (const id of [twin._id, waiting._id])
      await request
        .delete(`/api/questions/delete-knowledge/${id}`)
        .set("Cookie", fixtures.admin.cookie)
        .send({ reason: "gone" });
    expect(await namesIn()).toEqual([]);
  });

  it("do not change when a waiting question is rejected or edited", async () => {
    const [waiting] = await store(["Hidden Name"], {
      approved: false,
      createdBy: "basic_user"
    });
    await buildAnswerNames();

    await request
      .put(`/api/questions/update-knowledge/${waiting._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ question: image, correctOption: "Other Name", difficulty: 1 });
    await request
      .delete(`/api/questions/reject-knowledge/${waiting._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ reason: "no" });

    expect(await namesIn()).toEqual([]);
  });
});

describe("answer names beside moderation", () => {
  const approve = (id) =>
    request
      .put(`/api/questions/approve-knowledge/${id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 2 });
  const edit = (id, correctOption) =>
    request
      .put(`/api/questions/update-knowledge/${id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ question: image, correctOption, difficulty: 1 });
  const counts = async () =>
    Object.fromEntries(
      (await AnswerName.find().lean()).map(({ norm, count }) => [norm, count])
    );

  it("still approves when the names cannot be updated", async () => {
    const [waiting] = await store(["Success Kid"], { approved: false });
    const failing = vi
      .spyOn(AnswerName, "findOneAndUpdate")
      .mockRejectedValueOnce(new Error("names down"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await approve(waiting._id);

    expect(res.status).toBe(200);
    expect((await KnowledgeQuestion.findById(waiting._id)).approved).toBe(true);
    expect(failing).toHaveBeenCalledTimes(1);
    failing.mockRestore();
    logged.mockRestore();
  });

  it("counts an approval once: approving again is refused and changes nothing", async () => {
    const [waiting] = await store(["Success Kid"], { approved: false });

    expect((await approve(waiting._id)).status).toBe(200);
    expect((await approve(waiting._id)).status).toBe(409);

    expect(await counts()).toEqual({ "success kid": 1 });
  });

  it("follow two edits in a row", async () => {
    const [question] = await store(["Alpha"]);
    await buildAnswerNames();

    await edit(question._id, "Beta");
    await edit(question._id, "Gamma");

    expect(await counts()).toEqual({ gamma: 1 });
  });

  it("follow two edits of the same question at the same time", async () => {
    const [question] = await store(["Alpha"]);
    await buildAnswerNames();

    await concurrently(2, (i) => edit(question._id, ["Beta", "Gamma"][i]));

    const { correctOption } = await KnowledgeQuestion.findById(question._id);
    expect(await counts()).toEqual({ [correctOption.toLowerCase()]: 1 });
  });
});

import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

// Ids in the order they were created; the documents are stored newest first.
const oldest = "000000000000000000000001";
const middle = "000000000000000000000002";
const newest = "000000000000000000000003";

const id = (hex) => new mongoose.Types.ObjectId(hex);

const classicDoc = (_id, extra = {}) => ({
  _id: id(_id),
  question: `Order test ${_id}`,
  options: ["1", "2", "3", "4"],
  correctOption: 1,
  explanation: "Because.",
  category: "Math",
  difficulty: 1,
  ...extra
});

const memeDoc = (_id, extra = {}) => ({
  _id: id(_id),
  question: "https://cdn.example.test/meme.jpg",
  correctOption: `Meme ${_id}`,
  difficulty: 1,
  ...extra
});

const admin = (path) => request.get(path).set("Cookie", fixtures.admin.cookie);

describe("the order of the moderation lists", () => {
  it("lists waiting questions oldest first, whatever order they were stored in", async () => {
    await ClassicQuestion.collection.insertMany(
      [newest, oldest, middle].map((id) => classicDoc(id, { approved: false }))
    );
    await KnowledgeQuestion.collection.insertMany(
      [newest, oldest, middle].map((id) => memeDoc(id, { approved: false }))
    );

    const classic = await admin("/api/questions/fetch-classic");
    const knowledge = await admin("/api/questions/fetch-knowledge");

    expect(classic.body.questions.map((q) => q._id)).toEqual([
      oldest,
      middle,
      newest
    ]);
    expect(knowledge.body.questions.map((q) => q._id)).toEqual([
      oldest,
      middle,
      newest
    ]);
  });

  // Unapproved and approved questions with and without reports, and a retired one.
  const storeReported = async () => {
    // Stored both ways: without the count field, and through the model.
    await ClassicQuestion.collection.insertMany([
      classicDoc(oldest, { approved: false }),
      classicDoc(newest, { approved: false, reportCount: 2 })
    ]);
    await ClassicQuestion.create(classicDoc(middle, { approved: false }));
    await ClassicQuestion.create(
      classicDoc("000000000000000000000004", {
        approved: false,
        reportCount: 1
      })
    );

    await ClassicQuestion.create([
      classicDoc("000000000000000000000005", {
        approved: true,
        reportCount: 3
      }),
      classicDoc("000000000000000000000006", { approved: true }),
      classicDoc("000000000000000000000007", {
        approved: true,
        reportCount: 5,
        retired: true
      }),
      classicDoc("000000000000000000000008", {
        approved: true,
        reportCount: 1
      })
    ]);
  };

  it("lists reported questions first when asked, approved ones from two reports", async () => {
    await storeReported();

    const res = await admin("/api/questions/fetch-classic?reported=1");

    expect(res.body.questions.map((q) => [q._id, q.reportCount])).toEqual([
      ["000000000000000000000005", 3],
      [newest, 2],
      ["000000000000000000000004", 1],
      [oldest, undefined],
      [middle, undefined]
    ]);
    expect(res.body.total).toBe(5);
  });

  it("lists only the waiting questions, oldest first, when reports are not asked for", async () => {
    await storeReported();

    const res = await admin("/api/questions/fetch-classic");

    expect(res.body.questions.map((q) => q._id)).toEqual([
      oldest,
      middle,
      newest,
      "000000000000000000000004"
    ]);
    expect(res.body.total).toBe(4);
    expect(res.body.questions.filter((q) => "reportReasons" in q)).toEqual([]);
  });

  it("refuses a reported filter it does not know", async () => {
    const res = await admin("/api/questions/fetch-classic?reported=yes");

    expect(res.status).toBe(400);
  });

  it("lists the matches of a search oldest first, whatever order they were stored in", async () => {
    await ClassicQuestion.collection.insertMany(
      [newest, oldest, middle].map((id) => classicDoc(id, { approved: true }))
    );

    const res = await admin("/api/questions/search-classic?searchQuery=Order");

    expect(res.status).toBe(200);
    expect(res.body.map((q) => q._id)).toEqual([oldest, middle, newest]);
  });
});

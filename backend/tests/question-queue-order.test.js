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

  it("lists the matches of a search oldest first, whatever order they were stored in", async () => {
    await ClassicQuestion.collection.insertMany(
      [newest, oldest, middle].map((id) => classicDoc(id, { approved: true }))
    );

    const res = await admin("/api/questions/search-classic?searchQuery=Order");

    expect(res.status).toBe(200);
    expect(res.body.map((q) => q._id)).toEqual([oldest, middle, newest]);
  });
});

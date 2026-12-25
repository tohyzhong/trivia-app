import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { classicDoc } from "./helpers/classicDoc.js";
import { SEEDED_PICTURE as IMAGE } from "./helpers/pictures.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const admin = (method, path) =>
  request[method](path).set("Cookie", fixtures.admin.cookie);

describe("admin search", () => {
  const search = (type, query) =>
    admin("get", `/api/questions/search-${type}`).query(query);

  it("finds a question by text with punctuation", async () => {
    await ClassicQuestion.create(
      classicDoc({ question: "Is C++ fast?", approved: true })
    );
    await ClassicQuestion.create(
      classicDoc({ question: "Is C fast?", approved: true })
    );

    const res = await search("classic", { searchQuery: "c++" });

    expect(res.status).toBe(200);
    expect(res.body.map((q) => q.question)).toEqual(["Is C++ fast?"]);
  });

  it("pages the matches in a stable order", async () => {
    await ClassicQuestion.insertMany(
      Array.from({ length: 55 }, (_, i) =>
        classicDoc({
          question: `Paged ${String(i).padStart(2, "0")}`,
          approved: true
        })
      )
    );

    const first = await search("classic", { searchQuery: "Paged" });
    const second = await search("classic", { searchQuery: "Paged", page: "2" });

    expect(first.body).toHaveLength(50);
    expect(second.body.map((q) => q.question)).toEqual([
      "Paged 50",
      "Paged 51",
      "Paged 52",
      "Paged 53",
      "Paged 54"
    ]);
    expect(first.body[0].question).toBe("Paged 00");
  });

  it("refuses a page that is not a number", async () => {
    const res = await search("knowledge", { searchQuery: "a", page: "0" });

    expect(res.status).toBe(400);
  });

  it("searches knowledge answers with punctuation", async () => {
    await KnowledgeQuestion.create({
      question: IMAGE,
      correctOption: "C++ Guy",
      difficulty: 1,
      approved: true
    });

    const res = await search("knowledge", { searchQuery: "c++" });

    expect(res.body.map((q) => q.correctOption)).toEqual(["C++ Guy"]);
  });
});

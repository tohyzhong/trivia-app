import { beforeEach, describe, it, expect } from "vitest";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";
import { seedQuestions } from "./helpers/questionSeed.js";

beforeEach(seedQuestions);

describe("GET /fetch-classic", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/fetch-classic")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it.each(["admin", "superadmin"])(
    "should return classic questions and categories for %s",
    async (role) => {
      const res = await request
        .get("/api/questions/fetch-classic")
        .set("Cookie", fixtures[role].cookie);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.questions)).toBe(true);
      expect(Array.isArray(res.body.categories)).toBe(true);
      expect(res.body.categories.length).toBe(2);
      expect(res.body.questions.length).toBe(1);
      expect(res.body.questions[0]).toMatchObject({
        question: "What is the capital of France?",
        options: ["Paris", "London", "Berlin", "Madrid"],
        correctOption: 1,
        explanation: "Paris is the capital of France.",
        category: "Community",
        difficulty: 1,
        approved: false,
        createdBy: "admin_user"
      });
      expect(res.body.categories.sort()).toEqual(["Community", "Math"].sort());
    }
  );
});

describe("GET /fetch-knowledge", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/fetch-knowledge")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it.each(["admin", "superadmin"])(
    "should return unapproved knowledge questions for %s",
    async (role) => {
      const res = await request
        .get("/api/questions/fetch-knowledge")
        .set("Cookie", fixtures[role].cookie);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.questions)).toBe(true);
      expect(res.body.questions.length).toBe(1);
      expect(res.body.questions[0]).toMatchObject({
        question: "blue.jpg",
        correctOption: "Blue Chinese Man",
        difficulty: 2,
        approved: false,
        createdBy: "admin_user",
        type: "knowledge"
      });
    }
  );
});

describe("GET /search-classic", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/search-classic?searchQuery=2")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return matching classic questions for admin", async () => {
    const res = await request
      .get("/api/questions/search-classic?searchQuery=2")
      .set("Cookie", fixtures.admin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "What is 2 + 2?",
      options: ["3", "4", "5", "6"],
      correctOption: 2,
      explanation: "2 + 2 equals 4.",
      category: "Math",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user",
      type: "classic"
    });
  });

  it("should return matching classic questions for superadmin", async () => {
    const res = await request
      .get("/api/questions/search-classic?searchQuery=admin")
      .set("Cookie", fixtures.superadmin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "What is 2 + 2?",
      options: ["3", "4", "5", "6"],
      correctOption: 2,
      explanation: "2 + 2 equals 4.",
      category: "Math",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user",
      type: "classic"
    });
  });
});

describe("GET /search-knowledge", () => {
  it("should deny access to normal users", async () => {
    const res = await request
      .get("/api/questions/search-knowledge?searchQuery=mike")
      .set("Cookie", fixtures.basic.cookie);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe("You are not authorised to do this.");
  });

  it("should return matching knowledge questions for admin", async () => {
    const res = await request
      .get("/api/questions/search-knowledge?searchQuery=mike")
      .set("Cookie", fixtures.admin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "green.jpg",
      correctOption: "Mike Wazowski",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user"
    });
  });

  it("should return matching knowledge questions for superadmin", async () => {
    const res = await request
      .get("/api/questions/search-knowledge?searchQuery=admin")
      .set("Cookie", fixtures.superadmin.cookie);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0]).toMatchObject({
      question: "green.jpg",
      correctOption: "Mike Wazowski",
      difficulty: 1,
      approved: true,
      createdBy: "superadmin_user"
    });
  });

  it("ignores letter case and reads pattern characters as plain text", async () => {
    const search = (searchQuery) =>
      request
        .get("/api/questions/search-knowledge")
        .query({ searchQuery })
        .set("Cookie", fixtures.admin.cookie);

    const otherCase = await search("mIKE");
    const pattern = await search(".*");

    expect(otherCase.body.map((q) => q.correctOption)).toEqual([
      "Mike Wazowski"
    ]);
    expect(pattern.body).toEqual([]);
  });
});

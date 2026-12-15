import { describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Profile from "../models/Profile.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const classic = (question, extra = {}) => ({
  question,
  options: ["a", "b", "c", "d"],
  correctOption: 1,
  explanation: "because",
  category: "Community",
  difficulty: 1,
  ...extra
});

const submitClassic = (cookie, question) =>
  request
    .post("/api/questions/request")
    .set("Cookie", cookie)
    .send({ ...classic(question), approved: false });

const submitKnowledge = (cookie, question) =>
  request
    .post("/api/questions/requestknowledge")
    .set("Cookie", cookie)
    .send({ question, answer: "An answer", difficulty: 1 });

const pending = (count, createdBy, size = 20) =>
  Array.from({ length: count }, (_, i) =>
    classic(`pending ${i} ${"x".repeat(size)}`, { approved: false, createdBy })
  );

describe("profile picture", () => {
  const setPicture = (cookie, username, profilePictureUrl) =>
    request
      .post("/api/settings/update-profile-picture")
      .set("Cookie", cookie)
      .send({ username, profilePictureUrl });

  it("accepts an https address on an allowed image host", async () => {
    const player = await createUser();
    const url = "https://i.imgur.com/avatar.png";

    const res = await setPicture(player.cookie, player.username, url);

    expect(res.status).toBe(200);
    expect(
      (await Profile.findOne({ username: player.username })).profilePicture
    ).toBe(url);
  });

  it.each([
    ["a data: URI", `data:image/png;base64,${"A".repeat(5000)}`],
    ["plain http", "http://i.imgur.com/avatar.png"],
    ["a host that is not allowed", "https://evil.example/avatar.png"],
    ["a script URL", "javascript:alert(1)"],
    ["a file name", "avatar.png"],
    ["embedded credentials", "https://user:pw@i.imgur.com/avatar.png"],
    ["over 300 characters", `https://i.imgur.com/${"a".repeat(300)}.png`]
  ])("refuses %s and keeps the old picture", async (_, url) => {
    const player = await createUser({
      profile: { profilePicture: "https://i.imgur.com/old.png" }
    });

    const res = await setPicture(player.cookie, player.username, url);

    expect(res.status).toBe(400);
    expect(
      (await Profile.findOne({ username: player.username })).profilePicture
    ).toBe("https://i.imgur.com/old.png");
  });
});

describe("report quota", () => {
  it("answers 429 to the 11th report from one account in an hour", async () => {
    const send = (cookie) =>
      request
        .post("/api/profile/report")
        .set("Cookie", cookie)
        .send({
          reported: "nobody",
          source: "profile",
          reasons: ["Spam"]
        });

    const statuses = [];
    for (let i = 0; i < 11; i++)
      statuses.push((await send(fixtures.basic.cookie)).status);

    expect(statuses.slice(0, 10)).not.toContain(429);
    expect(statuses[10]).toBe(429);
    expect((await send(fixtures.admin.cookie)).status).not.toBe(429);
  });
});

describe("one open report per reporter and target", () => {
  it("stores one report when the same reporter sends two at once", async () => {
    const target = await createUser();
    const reporter = await createUser();

    const results = await concurrently(2, (i) =>
      request
        .post("/api/profile/report")
        .set("Cookie", reporter.cookie)
        .send({
          reported: target.username,
          source: "profile",
          reasons: [i ? "Spam" : "Inappropriate Username"]
        })
    );

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = await Profile.findOne({ username: target.username });
    expect(Object.keys(stored.reports)).toEqual([reporter.username]);
    expect(stored.reports[reporter.username]).toHaveLength(1);
  });
});

describe("waiting question cap", () => {
  it("refuses the 21st waiting classic submission with 429", async () => {
    await ClassicQuestion.insertMany(pending(20, fixtures.basic.username));

    const res = await submitClassic(fixtures.basic.cookie, "One too many");

    expect(res.status).toBe(429);
    expect(await ClassicQuestion.countDocuments({ approved: false })).toBe(20);
  });

  it("refuses the 21st waiting knowledge submission with 429", async () => {
    await KnowledgeQuestion.insertMany(
      Array.from({ length: 20 }, (_, i) => ({
        question: `pic${i}.jpg`,
        correctOption: "x",
        difficulty: 1,
        approved: false,
        createdBy: fixtures.basic.username
      }))
    );

    expect(
      (
        await submitKnowledge(
          fixtures.basic.cookie,
          "https://img.example.test/pic-late.jpg"
        )
      ).status
    ).toBe(429);
  });

  it("does not count approved questions or other people's against the cap", async () => {
    await ClassicQuestion.insertMany([
      ...pending(20, fixtures.admin.username),
      ...pending(20, fixtures.basic.username).map((q) => ({
        ...q,
        approved: true
      }))
    ]);

    const res = await submitClassic(fixtures.basic.cookie, "Fresh question");

    expect(res.status).toBe(201);
  });
});

describe("repeated question submissions", () => {
  it("refuses a question whose text equals one of the player's waiting ones, with 409", async () => {
    await submitClassic(fixtures.basic.cookie, "What is the tallest tree?");

    const res = await submitClassic(
      fixtures.basic.cookie,
      "  what is  the TALLEST tree? "
    );

    expect(res.status).toBe(409);
    expect(await ClassicQuestion.countDocuments({})).toBe(1);
  });

  it("refuses a question whose text equals an approved one, with or without the contributor tag", async () => {
    await ClassicQuestion.insertMany([
      classic("Which planet is red?", { approved: true }),
      classic("[Contributed by someone] Which river is longest?", {
        approved: true
      })
    ]);

    const first = await submitClassic(
      fixtures.basic.cookie,
      "which planet is red?"
    );
    const second = await submitClassic(
      fixtures.basic.cookie,
      "Which river is longest?"
    );

    expect([first.status, second.status]).toEqual([409, 409]);
  });

  it("accepts the same text from another player's waiting submission", async () => {
    await ClassicQuestion.insertMany([
      classic("[Contributed by admin] Same words", {
        approved: false,
        createdBy: fixtures.admin.username
      })
    ]);

    const res = await submitClassic(fixtures.basic.cookie, "Same words");

    expect(res.status).toBe(201);
  });

  it("refuses a knowledge question that repeats a waiting one with 409", async () => {
    await submitKnowledge(
      fixtures.basic.cookie,
      "https://img.example.test/dog.jpg"
    );

    const res = await submitKnowledge(
      fixtures.basic.cookie,
      " https://img.example.test/DOG.jpg"
    );

    expect(res.status).toBe(409);
  });
});

describe("moderation queue", () => {
  const seedQueue = () =>
    ClassicQuestion.insertMany(pending(190, "someone", 15_000));
  const fetchPage = (page) =>
    request
      .get(`/api/questions/fetch-classic${page ? `?page=${page}` : ""}`)
      .set("Cookie", fixtures.admin.cookie);

  it("loads page 1 of 190 large submissions with 50 of them", async () => {
    await seedQueue();

    const res = await fetchPage();

    expect(res.status).toBe(200);
    expect(res.body.questions).toHaveLength(50);
    expect(res.body).toMatchObject({ page: 1, pages: 4, total: 190 });
    expect(res.body.categories).toEqual(["Community"]);
  });

  it("serves the last page with what is left and an empty page past the end", async () => {
    await seedQueue();

    expect((await fetchPage(4)).body.questions).toHaveLength(40);
    expect((await fetchPage(5)).body.questions).toHaveLength(0);
  });

  it("gives each question once, in order, across pages", async () => {
    await seedQueue();

    const ids = [];
    for (const page of [1, 2, 3, 4])
      ids.push(...(await fetchPage(page)).body.questions.map((q) => q._id));

    expect(new Set(ids).size).toBe(190);
  });

  it.each(["0", "-1", "abc", "1.5", "99999999"])(
    "refuses page=%s with 400",
    async (page) => {
      expect((await fetchPage(page)).status).toBe(400);
    }
  );

  it("pages the knowledge queue the same way", async () => {
    await KnowledgeQuestion.insertMany(
      Array.from({ length: 60 }, (_, i) => ({
        question: `k${i}.jpg`,
        correctOption: "x",
        difficulty: 1,
        approved: false,
        createdBy: "someone"
      }))
    );

    const res = await request
      .get("/api/questions/fetch-knowledge?page=2")
      .set("Cookie", fixtures.admin.cookie);

    expect(res.body.questions).toHaveLength(10);
    expect(res.body).toMatchObject({ page: 2, pages: 2, total: 60 });
  });
});

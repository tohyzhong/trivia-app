import { describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import { saveSubmission } from "../utils/questionQueue.js";
import { concurrently } from "./helpers/concurrently.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const classicBody = (question) => ({
  question,
  options: ["a", "b", "c", "d"],
  correctOption: 1,
  explanation: "because",
  category: "Community",
  difficulty: 1
});

const submit = (question) =>
  request
    .post("/api/questions/request")
    .set("Cookie", fixtures.basic.cookie)
    .send(classicBody(question));

const storedFor = (createdBy) =>
  ClassicQuestion.find({ createdBy, approved: false }).lean();

// A response that records what it was told.
const fakeRes = () => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
  return res;
};

const newDoc = (question, createdBy = "writer") =>
  new ClassicQuestion({
    question: `[Contributed by ${createdBy}] ${question}`,
    options: ["a", "b", "c", "d"],
    correctOption: 1,
    explanation: "because",
    category: "Community",
    difficulty: 1,
    approved: false,
    createdBy
  });

describe("telling two submitted texts apart", () => {
  it("stores a text and the same text with its spaces run together as different questions", async () => {
    const first = await submit("Ab");
    const second = await submit("A b");

    expect([first.status, second.status]).toEqual([201, 201]);
  });

  it("stores one of the same words sent at once with different amounts of spacing", async () => {
    const responses = await concurrently(10, (i) =>
      submit(i % 2 ? "Same words here" : "Same  words  here")
    );

    expect(responses.filter((res) => res.status === 201)).toHaveLength(1);
    expect(responses.filter((res) => res.status === 409)).toHaveLength(9);
    expect(await storedFor(fixtures.basic.username)).toHaveLength(1);
  });

  it("stores one of the same words sent at once with and without spaces round them", async () => {
    const results = await concurrently(10, (i) =>
      saveSubmission(
        fakeRes(),
        newDoc("Same words here"),
        i % 2 ? " Same words here " : "Same words here"
      )
    );

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await storedFor("writer")).toHaveLength(1);
  });

  it("refuses a waiting question from before the submission keys with spaces round its text", async () => {
    await ClassicQuestion.create({
      ...classicBody("[Contributed by writer] Same words here"),
      createdBy: "writer",
      approved: false
    });
    const res = fakeRes();

    const saved = await saveSubmission(
      res,
      newDoc("Same words here"),
      " Same words here "
    );

    expect(saved).toBe(false);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(await storedFor("writer")).toHaveLength(1);
  });

  it("keeps the key of a stored submission as a 64 character hexadecimal digest", async () => {
    await submit("Which planet is red?");

    const [stored] = await storedFor(fixtures.basic.username);

    expect(stored.submissionKey).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("what saving a submission answers", () => {
  it("answers true and says nothing when the question is stored", async () => {
    const res = fakeRes();

    const saved = await saveSubmission(res, newDoc("A new text"), "A new text");

    expect(saved).toBe(true);
    expect(res.status).not.toHaveBeenCalled();
    expect(await storedFor("writer")).toHaveLength(1);
  });

  it("answers false and 409 with a message when the player sent the text before", async () => {
    await saveSubmission(fakeRes(), newDoc("A new text"), "A new text");
    const res = fakeRes();

    const saved = await saveSubmission(res, newDoc("A new text"), "A new text");

    expect(saved).toBe(false);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      message: "This question was already submitted."
    });
  });

  it("answers false and 429 with a message when 20 questions are waiting", async () => {
    for (let i = 0; i < 20; i++)
      await saveSubmission(fakeRes(), newDoc(`Text ${i}`), `Text ${i}`);
    const res = fakeRes();

    const saved = await saveSubmission(res, newDoc("One more"), "One more");

    expect(saved).toBe(false);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith({
      message: "You have too many questions waiting for review."
    });
    expect(await storedFor("writer")).toHaveLength(20);
  });

  it("passes on a database failure other than a taken key, and stores nothing", async () => {
    const doc = newDoc("A new text");
    vi.spyOn(doc, "save").mockRejectedValue(new Error("disk full"));
    const res = fakeRes();

    await expect(saveSubmission(res, doc, "A new text")).rejects.toThrow(
      "disk full"
    );

    expect(res.status).not.toHaveBeenCalled();
    expect(await storedFor("writer")).toHaveLength(0);
  });

  it("stores the question in the next slot when a slot is taken by an error that names no key", async () => {
    const doc = newDoc("A new text");
    const save = doc.save.bind(doc);
    vi.spyOn(doc, "save")
      .mockRejectedValueOnce(
        Object.assign(new Error("duplicate"), { code: 11000 })
      )
      .mockImplementation(save);
    const res = fakeRes();

    const saved = await saveSubmission(res, doc, "A new text");

    expect(saved).toBe(true);
    expect(res.status).not.toHaveBeenCalled();
    expect(await storedFor("writer")).toHaveLength(1);
  });
});

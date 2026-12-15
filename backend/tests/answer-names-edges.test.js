import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAnswerNames } from "../game/answerNames.js";
import AnswerName, {
  adjustAnswerName,
  answerNameUpdate
} from "../models/AnswerName.js";

const namesIn = async () =>
  (await AnswerName.find().lean()).map((n) => n.name).sort();

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the update an answer makes to the answer names", () => {
  it("is keyed by the normalised answer and counts the delta", () => {
    expect(answerNameUpdate("Café Olé!", 1)).toEqual({
      filter: { norm: "cafe ole" },
      update: {
        $inc: { count: 1 },
        $setOnInsert: { name: "Café Olé!", tokens: ["ole"] }
      }
    });
  });

  it.each([
    ["one word", "Paris", []],
    ["two words", "New York", ["york"]],
    ["four words", "Lord of the Rings", ["of the rings", "the rings", "rings"]]
  ])("lists every suffix from a later word of %s", (_, answer, tokens) => {
    expect(answerNameUpdate(answer, 1).update.$setOnInsert.tokens).toEqual(
      tokens
    );
  });

  it("takes a number as its text", () => {
    expect(answerNameUpdate(1984, -1)).toEqual({
      filter: { norm: "1984" },
      update: {
        $inc: { count: -1 },
        $setOnInsert: { name: "1984", tokens: [] }
      }
    });
  });

  it.each([
    ["no letters or digits", "?!"],
    ["only spaces", "   "],
    ["empty", ""],
    ["null", null],
    ["undefined", undefined],
    ["a boolean", true],
    ["an object", { name: "Paris" }],
    ["a list", ["Paris"]]
  ])("is nothing for an answer that is %s", (_, answer) => {
    expect(answerNameUpdate(answer, 1)).toBeNull();
  });
});

describe("counting an answer name", () => {
  it("leaves the names as they are for an answer nobody can search for", async () => {
    await adjustAnswerName("Paris", 1);

    await expect(adjustAnswerName("?!", 1)).resolves.toBeUndefined();
    await expect(adjustAnswerName(null, -1)).resolves.toBeUndefined();

    expect(await namesIn()).toEqual(["Paris"]);
  });
});

// Runs the rebuild on a view of its build collection whose methods named in `overrides` are
// replaced: each override gets the real collection and returns the replacement.
const viaBuildCollection = (overrides) => {
  const original = mongoose.connection.collection.bind(mongoose.connection);
  vi.spyOn(mongoose.connection, "collection").mockImplementation((name) => {
    const collection = original(name);
    if (name !== "answernames_building") return collection;
    return new Proxy(collection, {
      get: (target, property) =>
        overrides[property]
          ? overrides[property](target)
          : typeof target[property] === "function"
            ? target[property].bind(target)
            : target[property]
    });
  });
};

describe("a rebuild of the answer names", () => {
  it("skips an answer with no letters or digits and keeps a number", async () => {
    const total = await buildAnswerNames(["Paris", "?!", "  ", null, 42]);

    expect(total).toBe(2);
    expect(await namesIn()).toEqual(["42", "Paris"]);
  });

  it("writes a bank larger than one batch in batches of 1000 and keeps every name", async () => {
    const sizes = [];
    viaBuildCollection({
      bulkWrite:
        (target) =>
        (ops, ...rest) => {
          sizes.push(ops.length);
          return target.bulkWrite(ops, ...rest);
        }
    });
    const answers = Array.from({ length: 2300 }, (_, i) => `Name ${i}`);

    const total = await buildAnswerNames(answers);

    expect(sizes).toEqual([1000, 1000, 300]);
    expect(total).toBe(2300);
    const counted = await AnswerName.find({ norm: /^name (0|999|1000|2299)$/ });
    expect(counted.map((n) => n.count)).toEqual([1, 1, 1, 1]);
  });

  describe("when dropping the unfinished set", () => {
    const failDropWith = (error) =>
      viaBuildCollection({ drop: () => () => Promise.reject(error) });

    it("goes on when there was nothing to drop", async () => {
      failDropWith(Object.assign(new Error("ns not found"), { code: 26 }));

      const total = await buildAnswerNames(["Paris"]);

      expect(total).toBe(1);
      expect(await namesIn()).toEqual(["Paris"]);
    });

    it("stops with the error, and keeps the previous names, when the drop is refused", async () => {
      await buildAnswerNames(["Old"]);
      const refusal = Object.assign(new Error("not authorized"), { code: 13 });
      failDropWith(refusal);
      vi.spyOn(console, "error").mockImplementation(() => {});

      await expect(buildAnswerNames(["New"])).rejects.toBe(refusal);

      expect(await namesIn()).toEqual(["Old"]);
    });
  });
});

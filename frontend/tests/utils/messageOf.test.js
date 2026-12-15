import { describe, expect, it } from "vitest";
import { messageOf } from "../../src/utils/messageOf.ts";

describe("messageOf", () => {
  it.each([
    [
      "every validation rule, not only the first the server repeats in `message`",
      { message: "A", errors: [{ msg: "A" }, { msg: "B" }, { msg: "C" }] },
      "A\nB\nC"
    ],
    ["a message", { message: "User is banned" }, "User is banned"],
    ["an error", { error: "Token already used" }, "Token already used"],
    ["a message over an error", { message: "M", error: "E" }, "M"],
    [
      "the message when the rule list is empty",
      { message: "M", errors: [] },
      "M"
    ],
    [
      "the message when errors is not a list",
      { message: "M", errors: "x" },
      "M"
    ],
    ["the error when message is not text", { message: {}, error: "E" }, "E"],
    [
      "the rules that carry text",
      { errors: [{ msg: "A" }, {}, { msg: 7 }, null, { msg: "B" }] },
      "A\nB"
    ]
  ])("reads %s", (_, body, expected) => {
    expect(messageOf(body, "fallback")).toBe(expected);
  });

  it.each([
    ["an empty body", {}],
    ["errors that is not a list", { errors: "x" }],
    ["a message that is not text", { message: {} }],
    ["no usable rule", { errors: [{}] }],
    ["an empty message", { message: "" }]
  ])("uses the fallback for %s", (_, body) => {
    expect(messageOf(body, "fallback")).toBe("fallback");
  });
});

import { describe, it, expect } from "vitest";
import { validateEdit } from "../../src/components/questionrequest/admin/validateEdit";

const classic = (change = {}) => ({
  question: "What is 2 + 2?",
  options: ["1", "2", "3", "4"],
  correctOption: 4,
  explanation: "2 + 2 = 4",
  difficulty: 1,
  ...change
});
const knowledge = (change = {}) => ({
  question: "https://img.example/earth.jpg",
  correctOption: "Earth",
  difficulty: 2,
  ...change
});

const QUESTION = "Question is required.";
const WHOLE = "Difficulty must be a whole number.";
const RANGE = "Difficulty must be between 1 and 5.";
const OPTIONS = "Every option needs text.";
const WHOLE_OPTION = "Correct option must be a whole number between 1 and 4.";

describe("validateEdit for a classic question", () => {
  const withCategory = { category: "General" };

  it("accepts a complete question", () => {
    expect(validateEdit("classic", classic(), withCategory)).toBeNull();
  });

  it("accepts a contributed question that has text of its own", () => {
    expect(
      validateEdit(
        "classic",
        classic({ question: "[Contributed by u1] What is 2 + 2?" }),
        withCategory
      )
    ).toBeNull();
  });

  it.each([
    ["the lowest difficulty", { difficulty: 1 }],
    ["the highest difficulty", { difficulty: 5 }],
    ["the first correct option", { correctOption: 1 }],
    ["the last correct option", { correctOption: 4 }]
  ])("accepts %s", (_, change) => {
    expect(validateEdit("classic", classic(change), withCategory)).toBeNull();
  });

  it.each([
    ["a question of only spaces", { question: "   " }, QUESTION],
    ["no question", { question: undefined }, QUESTION],
    [
      "a contributed question with no text of its own",
      { question: "[Contributed by u1]" },
      QUESTION
    ],
    [
      "a contributed question whose text is only spaces",
      { question: "[Contributed by u1]   " },
      QUESTION
    ],
    [
      "no explanation",
      { explanation: "" },
      "Explanation is required for classic questions."
    ],
    [
      "an explanation of only spaces",
      { explanation: "  " },
      "Explanation is required for classic questions."
    ],
    [
      "an explanation left out",
      { explanation: undefined },
      "Explanation is required for classic questions."
    ],
    ["three options", { options: ["1", "2", "3"] }, OPTIONS],
    ["five options", { options: ["1", "2", "3", "4", "5"] }, OPTIONS],
    ["a blank option", { options: ["1", " ", "3", "4"] }, OPTIONS],
    ["no options", { options: undefined }, OPTIONS],
    [
      "a correct option that is not a number",
      { correctOption: NaN },
      "Please select a correct option."
    ],
    ["a fractional correct option", { correctOption: 2.5 }, WHOLE_OPTION],
    ["a correct option below 1", { correctOption: 0 }, WHOLE_OPTION],
    ["a correct option above 4", { correctOption: 5 }, WHOLE_OPTION],
    ["a fractional difficulty", { difficulty: 2.5 }, WHOLE],
    ["a difficulty that is not a number", { difficulty: NaN }, WHOLE],
    ["no difficulty", { difficulty: undefined }, WHOLE],
    ["a difficulty below 1", { difficulty: 0 }, RANGE],
    ["a difficulty above 5", { difficulty: 6 }, RANGE]
  ])("refuses %s", (_, change, message) => {
    expect(validateEdit("classic", classic(change), withCategory)).toBe(
      message
    );
  });

  it.each([
    ["no category", undefined],
    ["an empty category", ""]
  ])("refuses %s", (_, category) => {
    expect(validateEdit("classic", classic(), { category })).toBe(
      "Please select a category."
    );
  });

  it("names the first problem, in the order the form is read", () => {
    const everythingWrong = classic({
      question: "",
      explanation: "",
      options: [],
      correctOption: 9,
      difficulty: 9
    });

    expect(validateEdit("classic", everythingWrong, {})).toBe(QUESTION);
    expect(
      validateEdit("classic", { ...everythingWrong, question: "q" }, {})
    ).toBe("Please select a category.");
    expect(
      validateEdit(
        "classic",
        { ...everythingWrong, question: "q" },
        withCategory
      )
    ).toBe("Explanation is required for classic questions.");
    expect(
      validateEdit(
        "classic",
        { ...everythingWrong, question: "q", explanation: "e" },
        withCategory
      )
    ).toBe(OPTIONS);
  });
});

describe("validateEdit for a knowledge question", () => {
  it("accepts a question whose picture loads", () => {
    expect(
      validateEdit("knowledge", knowledge(), { pictureLoads: true })
    ).toBeNull();
  });

  it("accepts a question whose picture is not being checked", () => {
    expect(validateEdit("knowledge", knowledge(), {})).toBeNull();
  });

  it.each([
    ["a blank picture address", { question: "  " }, QUESTION],
    ["a blank answer", { correctOption: "   " }, "Correct answer is required."],
    ["no answer", { correctOption: undefined }, "Correct answer is required."],
    ["a fractional difficulty", { difficulty: 2.5 }, WHOLE],
    ["a difficulty that is not a number", { difficulty: NaN }, WHOLE],
    ["a difficulty below 1", { difficulty: 0 }, RANGE],
    ["a difficulty above 5", { difficulty: 6 }, RANGE]
  ])("refuses %s", (_, change, message) => {
    expect(
      validateEdit("knowledge", knowledge(change), { pictureLoads: true })
    ).toBe(message);
  });

  it.each([
    ["a picture that does not load", false],
    ["a picture that has not been checked yet", null]
  ])("refuses %s", (_, pictureLoads) => {
    expect(validateEdit("knowledge", knowledge(), { pictureLoads })).toBe(
      "Please provide a valid image."
    );
  });

  it("names a wrong difficulty before a picture that does not load", () => {
    expect(
      validateEdit("knowledge", knowledge({ difficulty: 2.5 }), {
        pictureLoads: false
      })
    ).toBe(WHOLE);
  });
});

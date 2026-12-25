import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import defaultAvatar from "../../src/assets/default-avatar.jpg";
import QuestionImage from "../../src/components/game/quiz/QuestionImage";
import { pictureSrc } from "../../src/utils/pictureSrc";

const UPLOADED = `/api/pictures/${"a".repeat(64)}.webp`;

describe("pictureSrc", () => {
  it("loads an uploaded picture from the API server", () => {
    expect(pictureSrc(UPLOADED)).toBe(`http://api.test${UPLOADED}`);
  });

  it("uses a stored outside address as it is", () => {
    expect(pictureSrc("https://i.imgur.com/a.png")).toBe(
      "https://i.imgur.com/a.png"
    );
  });

  it.each([[""], [undefined]])("gives the default avatar for %j", (missing) => {
    expect(pictureSrc(missing)).toBe(defaultAvatar);
  });

  it("shows an uploaded question picture from the API server", () => {
    render(<QuestionImage src={UPLOADED} />);

    expect(screen.getByRole("img", { name: "Question image" })).toHaveAttribute(
      "src",
      `http://api.test${UPLOADED}`
    );
  });
});

import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ActionFeedback from "../../src/components/settingspage/ActionFeedback";

const page = (message) => (
  <>
    <button type="button">Elsewhere</button>
    <ActionFeedback message={message} failed={false} />
  </>
);
const result = () => screen.getByRole("status").parentElement;
const elsewhere = () => screen.getByRole("button", { name: "Elsewhere" });

describe("action feedback focus", () => {
  it("stays where it is while there is no message", () => {
    const { rerender } = render(page([]));

    elsewhere().focus();
    rerender(page([]));

    expect(elsewhere()).toHaveFocus();
  });

  it("moves to each new result once", () => {
    const { rerender } = render(page("Saved."));
    expect(result()).toHaveFocus();

    elsewhere().focus();
    rerender(page("Saved."));
    expect(elsewhere()).toHaveFocus();
    rerender(page("Removed."));

    expect(result()).toHaveFocus();
  });
});

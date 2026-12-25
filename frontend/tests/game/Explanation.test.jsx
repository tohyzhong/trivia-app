import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Explanation from "../../src/components/game/quiz/Explanation";

const popup = (setActive, text = "Because.") => (
  <Explanation setActive={setActive} explanation={text} />
);
const backdrop = () => document.querySelector(".explanation-popup-full");

afterEach(() => vi.restoreAllMocks());

describe("explanation popup", () => {
  it("closes on a press outside the box and stays on a press inside it", () => {
    const setActive = vi.fn();
    render(popup(setActive));

    fireEvent.mouseDown(screen.getByText("Because."));
    expect(setActive).not.toHaveBeenCalled();
    fireEvent.mouseDown(backdrop());

    expect(setActive).toHaveBeenCalledWith(false);
  });

  it("listens for outside presses once while the same closer is passed", () => {
    const listen = vi.spyOn(document, "addEventListener");
    const setActive = vi.fn();
    const { rerender } = render(popup(setActive));

    rerender(popup(setActive, "Another reason."));

    expect(
      listen.mock.calls.filter(([event]) => event === "mousedown")
    ).toHaveLength(1);
  });

  it("closes through the closer it was last given", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(popup(first));

    rerender(popup(second));
    fireEvent.mouseDown(backdrop());

    expect(second).toHaveBeenCalledWith(false);
    expect(first).not.toHaveBeenCalled();
  });

  it.each(["https://en.wikipedia.org/wiki/Mars", "http://example.com/mars"])(
    "opens %s in a new tab, so the match page stays",
    (address) => {
      render(popup(vi.fn(), `Because. [Source](${address})`));

      const link = screen.getByRole("link", {
        name: "Source (opens in a new tab)"
      });

      expect(link).toHaveAttribute("href", address);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel").split(" ")).toContain("noopener");
      expect(link.getAttribute("rel").split(" ")).toContain("noreferrer");
    }
  );

  // Players write the explanations of their own questions.
  it.each([
    "javascript:alert(1)",
    "mailto:someone@example.com",
    "/leaderboard",
    "#top",
    "//example.com/mars"
  ])("shows the text of a link to %s without making it a link", (address) => {
    render(popup(vi.fn(), `[Source](${address})`));

    expect(screen.getByText("Source")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

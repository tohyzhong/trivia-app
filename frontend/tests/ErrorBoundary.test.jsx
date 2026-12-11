import "@testing-library/jest-dom";
import React from "react";
import { describe, it, vi, beforeEach, afterEach, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ErrorBoundary from "../src/components/ErrorBoundary.tsx";

const Bomb = ({ message }) => {
  throw new Error(message);
};

let reload;

beforeEach(() => {
  sessionStorage.clear();
  reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ErrorBoundary recovery screen", () => {
  it("shows a recovery screen whose Reload button reloads the page", () => {
    render(
      <ErrorBoundary>
        <Bomb message="boom" />
      </ErrorBoundary>
    );

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("renders children when nothing throws", () => {
    render(
      <ErrorBoundary>
        <p>fine</p>
      </ErrorBoundary>
    );

    expect(screen.getByText("fine")).toBeInTheDocument();
  });
});

describe("ErrorBoundary automatic reload after a deploy", () => {
  it.each([
    "Failed to fetch dynamically imported module: /assets/x-1.js",
    "Importing a module script failed.",
    "error loading dynamically imported module: /assets/x-1.js"
  ])("reloads once automatically on a stale chunk error: %s", (message) => {
    const view = () =>
      render(
        <ErrorBoundary>
          <Bomb message={message} />
        </ErrorBoundary>
      );

    view();
    expect(reload).toHaveBeenCalledTimes(1);

    view();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("Something went wrong").length).toBeGreaterThan(
      0
    );
  });

  it("shows the recovery screen without auto reload when site storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.stubGlobal("sessionStorage", { getItem: blocked, setItem: blocked });

    render(
      <ErrorBoundary>
        <Bomb message="Failed to fetch dynamically imported module: /a.js" />
      </ErrorBoundary>
    );

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not auto reload for an ordinary error", () => {
    render(
      <ErrorBoundary>
        <Bomb message="boom" />
      </ErrorBoundary>
    );

    expect(reload).not.toHaveBeenCalled();
  });
});

import "@testing-library/jest-dom";
import React, { StrictMode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { setUser } from "../../src/redux/userSlice.tsx";
import ModeSelect from "../../src/components/game/subcomponents/ModeSelect.tsx";
import {
  multiplayerSubmodes,
  soloSubmodes
} from "../../src/components/game/gameModes.ts";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderModes = (submodes, setActive = vi.fn(), options) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/play"]}>
        <ModeSelect mode="Pick" submodes={submodes} setActive={setActive} />
        <Where />
      </MemoryRouter>
    </Provider>,
    options
  );

const where = () => screen.getByTestId("where").textContent;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {}))
  );
  store.dispatch(setUser({ username: "alice", verified: true }));
});

afterEach(() => vi.unstubAllGlobals());

describe("Mode tiles", () => {
  it.each([
    ["Classic", "solo-classic", "/api/lobby/create", soloSubmodes],
    ["Knowledge", "solo-knowledge", "/api/knowledgelobby/create", soloSubmodes],
    [
      "Co-op - Classic",
      "coop-classic",
      "/api/lobby/create",
      multiplayerSubmodes
    ],
    [
      "Co-op - Knowledge",
      "coop-knowledge",
      "/api/knowledgelobby/create",
      multiplayerSubmodes
    ],
    [
      "Versus - Classic",
      "versus-classic",
      "/api/lobby/create",
      multiplayerSubmodes
    ],
    [
      "Versus - Knowledge",
      "versus-knowledge",
      "/api/knowledgelobby/create",
      multiplayerSubmodes
    ]
  ])("create a %s lobby: %s", (name, gameType, path, submodes) => {
    renderModes(submodes);

    fireEvent.click(screen.getByText(name));

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe(`http://api.test${path}`);
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({ gameType, player: "alice" });
  });

  it("open the lobby list from Browse Lobbies", () => {
    renderModes(multiplayerSubmodes);

    fireEvent.click(screen.getByText("Browse Lobbies"));

    expect(where()).toBe("/play/lobbies");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("do nothing for the mode still to come", () => {
    renderModes(multiplayerSubmodes);

    fireEvent.click(screen.getByText("Coming Soon..."));

    expect(where()).toBe("/play");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("scroll sideways with the mouse wheel instead of scrolling the page", () => {
    // StrictMode mounts twice: a listener left behind would scroll twice as far.
    renderModes(soloSubmodes, vi.fn(), { wrapper: StrictMode });
    const strip = screen
      .getByText("Classic")
      .closest(".submode-select-content");
    // jsdom has no layout, so it never moves an element's scroll position itself.
    Object.defineProperty(strip, "scrollLeft", { value: 10, writable: true });

    const pageScrolls = fireEvent.wheel(strip, { deltaY: 120 });

    expect(strip.scrollLeft).toBe(130);
    expect(pageScrolls).toBe(false);
  });

  it("leave a sideways swipe to the browser", () => {
    renderModes(soloSubmodes);
    const strip = screen
      .getByText("Classic")
      .closest(".submode-select-content");

    const browserScrolls = fireEvent.wheel(strip, { deltaX: 120, deltaY: 0 });

    expect(browserScrolls).toBe(true);
  });

  it("close on a press outside the popup, not on a press inside it", () => {
    const setActive = vi.fn();
    const { container } = renderModes(soloSubmodes, setActive);

    fireEvent.mouseDown(screen.getByText("Pick"));

    expect(setActive).not.toHaveBeenCalled();

    fireEvent.mouseDown(
      container.querySelector(".submode-select-container-full")
    );

    expect(setActive).toHaveBeenCalledWith(false);
  });
});

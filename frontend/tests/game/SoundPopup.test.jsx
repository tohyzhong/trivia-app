import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store.tsx";
import { updateSoundSettings } from "../../src/redux/soundSettingsSlice.tsx";
import SoundPage from "../../src/components/game/subcomponents/SoundPage.tsx";

vi.mock("../../src/utils/soundManager", () => ({ playClickSound: vi.fn() }));

beforeEach(() => {
  store.dispatch(
    updateSoundSettings({
      overallSound: 100,
      bgmVolume: 100,
      sfxVolume: 100,
      profanityEnabled: false
    })
  );
});

const renderPage = (props) =>
  render(
    <Provider store={store}>
      <SoundPage {...props} />
    </Provider>
  );
const gear = () => screen.getByRole("button", { name: "Game settings" });

describe("sound popup", () => {
  it("opens from the gear with the mouse and closes from its close button", () => {
    renderPage();

    fireEvent.click(gear());
    expect(
      screen.getByRole("dialog", { name: "Game settings" })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Close game settings" })
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(gear()).toHaveFocus();
  });

  it("opens with Enter or Space on the gear and takes focus", () => {
    renderPage();

    fireEvent.keyDown(gear(), { key: "Enter" });

    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Close game settings" }),
      { key: " " }
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(gear(), { key: " " });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes on Escape", () => {
    renderPage();
    fireEvent.click(gear());

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("tells the page when it opens and closes", () => {
    const onOpenChange = vi.fn();
    renderPage({ onOpenChange });

    fireEvent.click(gear());
    fireEvent.click(
      screen.getByRole("button", { name: "Close game settings" })
    );

    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });
});

describe("volume rows", () => {
  const open = () => fireEvent.click(gear());

  it("names each slider and mute button after its row", () => {
    renderPage();
    open();

    ["Overall Sound", "BGM Volume", "SFX Volume"].forEach((label) => {
      expect(screen.getByRole("slider", { name: label })).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: `Mute ${label}` })
      ).toBeInTheDocument();
    });
  });

  it("brings back the level a row had before it was muted", () => {
    renderPage();
    open();
    fireEvent.change(screen.getByRole("slider", { name: "BGM Volume" }), {
      target: { value: "40" }
    });

    fireEvent.click(screen.getByRole("button", { name: "Mute BGM Volume" }));
    expect(store.getState().soundSettings.bgmVolume).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Unmute BGM Volume" }));
    expect(store.getState().soundSettings.bgmVolume).toBe(40);
    expect(store.getState().soundSettings.overallSound).toBe(100);
  });
});

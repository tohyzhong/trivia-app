import React from "react";
import { act, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";
import store from "../../src/redux/store";
import { updateSoundSettings } from "../../src/redux/soundSettingsSlice";
import { useInitSound } from "../../src/hooks/useInitSound";
import { playBGM, stopBGM } from "../../src/utils/soundManager";

vi.mock("../../src/utils/soundManager", () => ({
  setVolumeLevels: vi.fn(),
  playBGM: vi.fn(),
  stopBGM: vi.fn()
}));

const settings = (bgmVolume) =>
  updateSoundSettings({
    overallSound: 100,
    bgmVolume,
    sfxVolume: 100,
    profanityEnabled: false
  });

const open = () =>
  renderHook(({ mode }) => useInitSound(mode), {
    initialProps: { mode: "Lobby" },
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>
  });

beforeEach(() => {
  store.dispatch(settings(100));
  vi.clearAllMocks();
});

describe("background music", () => {
  it("is not restarted by a render that changes neither mode nor volume", () => {
    const { rerender } = open();

    rerender({ mode: "Lobby" });

    expect(playBGM).toHaveBeenCalledTimes(1);
    expect(stopBGM).not.toHaveBeenCalled();
  });

  it("switches track when the mode changes", () => {
    const { rerender } = open();

    rerender({ mode: "Quiz" });

    expect(stopBGM).toHaveBeenCalledTimes(1);
    expect(playBGM).toHaveBeenLastCalledWith("Quiz");
  });

  it("applies a volume change to the current mode", () => {
    open();

    act(() => {
      store.dispatch(settings(40));
    });

    expect(playBGM).toHaveBeenCalledTimes(2);
    expect(playBGM).toHaveBeenLastCalledWith("Lobby");
  });
});

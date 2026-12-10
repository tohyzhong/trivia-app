import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import React from "react";
import soundSettingsReducer from "../../src/redux/soundSettingsSlice.tsx";

const NOT_ALLOWED = Object.assign(new Error("blocked"), {
  name: "NotAllowedError"
});

let playing;
let playSpy;

// The browser media element is the external boundary: jsdom does not implement it.
const stubMedia = ({ blockFirstPlay, firstPlayError = NOT_ALLOWED }) => {
  playing = false;
  playSpy = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(() => {
      if (blockFirstPlay && playSpy.mock.calls.length === 1) {
        return Promise.reject(firstPlayError);
      }
      playing = true;
      return Promise.resolve();
    });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {
    playing = false;
  });
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(
    () => !playing
  );
};

const mountInitSound = async (overallSound = 100) => {
  const { useInitSound } = await import("../../src/hooks/useInitSound.tsx");
  const store = configureStore({
    reducer: { soundSettings: soundSettingsReducer },
    preloadedState: {
      soundSettings: {
        overallSound,
        bgmVolume: 100,
        sfxVolume: 100,
        profanityEnabled: false
      }
    }
  });
  const wrapper = ({ children }) => (
    <Provider store={store}>{children}</Provider>
  );
  return renderHook(() => useInitSound("Lobby"), { wrapper });
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// Autoplay is blocked on the first play() call; the hook then waits for a gesture.
const mountBlocked = async (options) => {
  stubMedia({ blockFirstPlay: true, ...options });
  const mounted = await mountInitSound();
  await flush();
  return mounted;
};

describe("background music", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("retries once on the first pointerup after autoplay is blocked", async () => {
    await mountBlocked();
    expect(playSpy).toHaveBeenCalledTimes(1);

    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(playSpy).toHaveBeenCalledTimes(2);

    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    document.dispatchEvent(new Event("keydown", { bubbles: true }));
    await flush();
    expect(playSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps the retry one-shot even if the music is paused again later", async () => {
    await mountBlocked();
    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(playSpy).toHaveBeenCalledTimes(2);

    playing = false; // the browser pauses the track, e.g. another tab takes audio focus
    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(playSpy).toHaveBeenCalledTimes(2);
  });

  it("does not wait for a gesture when playback fails for another reason", async () => {
    const aborted = Object.assign(new Error("aborted"), { name: "AbortError" });
    await mountBlocked({ firstPlayError: aborted });

    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("retries on a keydown gesture as well", async () => {
    await mountBlocked();
    document.dispatchEvent(new Event("keydown", { bubbles: true }));
    await flush();
    expect(playSpy).toHaveBeenCalledTimes(2);
  });

  it("does not retry after the player leaves the sound page", async () => {
    const { unmount } = await mountBlocked();
    unmount();
    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("never plays at effective volume 0, even after a gesture", async () => {
    stubMedia({ blockFirstPlay: false });
    await mountInitSound(0);
    document.dispatchEvent(new Event("pointerup", { bubbles: true }));
    await flush();
    expect(playSpy).not.toHaveBeenCalled();
  });
});

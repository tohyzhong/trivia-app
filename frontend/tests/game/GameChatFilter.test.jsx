import "@testing-library/jest-dom";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import store from "../../src/redux/store";
import { updateSoundSettings } from "../../src/redux/soundSettingsSlice";
import GameChat from "../../src/components/game/gamelobby/GameChat.tsx";

const built = vi.hoisted(() => ({ matchers: 0 }));
vi.mock("obscenity", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    RegExpMatcher: class extends real.RegExpMatcher {
      constructor(...args) {
        super(...args);
        built.matchers += 1;
      }
    }
  };
});

const showProfanities = (profanityEnabled) =>
  store.dispatch(
    updateSoundSettings({
      overallSound: 100,
      bgmVolume: 100,
      sfxVolume: 100,
      profanityEnabled
    })
  );

const chat = (messages) => (
  <Provider store={store}>
    <GameChat
      lobbyId="abc123"
      chatMessages={messages.map((message) => ({ sender: "alice", message }))}
    />
  </Provider>
);

afterEach(() => showProfanities(false));

describe("chat filter", () => {
  it.each([
    ["he has hit", "he has hit"],
    ["Pen Island", "Pen Island"],
    ["f u c k this", "f * * * this"],
    ["what the fuck", "what the f***"]
  ])("with the toggle off shows %j as %j", (sent, shown) => {
    render(chat([sent]));

    expect(screen.getByText(shown, { selector: ".chat-text" })).toBeVisible();
  });

  it("with the toggle on shows the message as sent", () => {
    showProfanities(true);

    render(chat(["what the fuck"]));

    expect(screen.getByText("what the fuck")).toBeVisible();
  });

  it("builds the matcher once, however often the chat renders", () => {
    const { rerender } = render(chat(["one"]));
    const beforeRerenders = built.matchers;

    rerender(chat(["one", "two"]));
    rerender(chat(["one", "two", "three"]));

    expect(built.matchers).toBe(beforeRerenders);
    expect(beforeRerenders).toBeGreaterThan(0);
  });
});

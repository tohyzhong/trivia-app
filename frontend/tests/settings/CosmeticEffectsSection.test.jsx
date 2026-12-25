import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import CosmeticEffectsSection from "../../src/components/settingspage/CosmeticEffectsSection";
import { setCosmeticEffects } from "../../src/redux/displaySettingsSlice";
import store from "../../src/redux/store";
import { declarationsOf } from "../cosmetics/stylesheets";

const DEVICE_NOTE =
  "Your device asks for reduced motion, so effects are off on this device whatever you choose here.";

const draw = () =>
  render(
    <Provider store={store}>
      <CosmeticEffectsSection />
    </Provider>
  );

const choice = (name) => screen.getByRole("radio", { name });

beforeEach(() => {
  store.dispatch(setCosmeticEffects("full"));
});

/** A device that asks for reduced motion, and matches no other media query. */
const stubReducedMotion = () => {
  let reduced = true;
  const listeners = new Set();
  vi.stubGlobal("matchMedia", (query) => ({
    get matches() {
      return reduced && query === "(prefers-reduced-motion: reduce)";
    },
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener)
  }));
  return {
    allowMotion: () => {
      reduced = false;
      listeners.forEach((listener) => listener());
    }
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the Cosmetic effects setting", () => {
  it("is a named group of three radios, each with a line of help", () => {
    draw();

    const group = screen.getByRole("radiogroup", { name: "Cosmetic effects" });
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    // one name, so the arrow keys move between them
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    expect(group).toContainElement(radios[0]);
    expect(choice("Full")).toHaveAccessibleDescription(
      "Everything moves, as designed."
    );
    expect(choice("Calm")).toHaveAccessibleDescription(
      "Only smooth, continuous motion. No flicker, flashes or sweeps."
    );
    expect(choice("Off")).toHaveAccessibleDescription("Nothing moves.");
  });

  it("says nothing about the device when it asks for no less motion", () => {
    draw();

    expect(screen.queryByText(DEVICE_NOTE)).not.toBeInTheDocument();
  });

  it("says effects are off while the device asks for reduced motion", () => {
    const device = stubReducedMotion();
    draw();

    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
      new RegExp(DEVICE_NOTE)
    );
    expect(choice("Full")).toBeChecked();

    act(() => device.allowMotion());

    expect(screen.queryByText(DEVICE_NOTE)).not.toBeInTheDocument();
  });

  it("rings a choice only for the keyboard's focus", () => {
    const ringed = declarationsOf(
      ".cosmetic-effects-choice:has(input:focus-visible)"
    );

    expect(ringed.outline).toMatch(/solid/);
  });

  it("shows the viewer's choice and stores a new one", () => {
    draw();
    expect(choice("Full")).toBeChecked();

    fireEvent.click(choice("Calm"));

    expect(choice("Calm")).toBeChecked();
    expect(store.getState().displaySettings.cosmeticEffects).toBe("calm");
  });
});

import { vi } from "vitest";

/** Makes the screen report a phone's width; undone by `vi.unstubAllGlobals`. */
export const stubPhone = () =>
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {}
  }));

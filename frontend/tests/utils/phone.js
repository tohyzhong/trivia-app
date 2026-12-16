import { vi } from "vitest";

/**
 * Makes the screen report a phone's width until `resize(false)`; undone by
 * `vi.unstubAllGlobals`.
 */
export const stubPhone = () => {
  let matches = true;
  const listeners = new Set();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return matches;
    },
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener)
  }));
  const resize = (phone) => {
    matches = phone;
    listeners.forEach((listener) => listener());
  };
  // Not a bare function: a hook would take one as its own teardown.
  return { resize };
};

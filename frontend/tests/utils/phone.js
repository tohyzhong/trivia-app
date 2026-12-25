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

/**
 * Makes media queries answer as for a screen `width` px wide, until `resize` gives another; undone
 * by `vi.unstubAllGlobals`.
 */
export const stubWidth = (initial) => {
  let width = initial;
  const listeners = new Set();
  vi.stubGlobal("matchMedia", (query) => ({
    get matches() {
      // Queries about anything else, such as reduced motion, do not match.
      const max = /max-width:\s*([\d.]+)px/.exec(query);
      return max !== null && width <= Number(max[1]);
    },
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener)
  }));
  const resize = (next) => {
    width = next;
    listeners.forEach((listener) => listener());
  };
  return { resize };
};

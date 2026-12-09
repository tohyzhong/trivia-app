import { vi } from "vitest";
import Lobby from "../../models/Lobby.js";

// Runs `during` right before the first Lobby.collection[method] call that `matches`, or right after
// it returns when `after` is set, so a second request can land exactly between two steps.
export function interleave(method, { matches, during, after = false }) {
  const real = Lobby.collection[method].bind(Lobby.collection);
  let pending = true;
  vi.spyOn(Lobby.collection, method).mockImplementation(async (...args) => {
    if (!pending || !matches(...args)) return real(...args);
    pending = false;
    if (!after) await during();
    const result = await real(...args);
    if (after) await during();
    return result;
  });
}

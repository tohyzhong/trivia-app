import { vi } from "vitest";
import Lobby from "../../models/Lobby.js";

// Runs `during` right before the first call of `collection[method]` (the lobbies') that `matches`, or right after
// it returns when `after` is set, so a second request can land exactly between two steps.
export function interleave(
  method,
  { matches, during, after = false, collection = Lobby.collection }
) {
  const real = collection[method].bind(collection);
  let pending = true;
  vi.spyOn(collection, method).mockImplementation(async (...args) => {
    if (!pending || !matches(...args)) return real(...args);
    pending = false;
    if (!after) await during();
    const result = await real(...args);
    if (after) await during();
    return result;
  });
}

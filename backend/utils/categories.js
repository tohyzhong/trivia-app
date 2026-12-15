import { PLAYABLE } from "../game/questionBank.js";
import ClassicQuestion from "../models/ClassicQuestion.js";

const CACHE_MS = 60 * 1000;

// shortcut: the list is kept per server instance and can be up to 60 s stale; use a shared cache
// or an event on question approval if categories must show up at once on every instance.
let cached;

/** The categories of the playable questions. */
export async function listedCategories() {
  if (!cached || cached.expires <= Date.now()) {
    const names = await ClassicQuestion.distinct("category", PLAYABLE);
    cached = { names, expires: Date.now() + CACHE_MS };
  }
  return cached.names;
}

export const clearCategoryCache = () => {
  cached = undefined;
};

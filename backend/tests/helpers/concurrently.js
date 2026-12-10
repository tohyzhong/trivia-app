import { vi } from "vitest";

/** Starts `n` calls of `fn(index)` in the same tick and resolves with all their results. */
export const concurrently = (n, fn) =>
  Promise.all(Array.from({ length: n }, (_, index) => fn(index)));

/**
 * Holds every `findOneAndUpdate` on `collection` until `reads` calls of `findOne` have returned,
 * so requests that read, modify and write the same document all work from the same stale read.
 * Returns a function that removes the hold.
 */
export function holdWritesUntilReads(collection, reads) {
  let seen = 0;
  let release;
  const allRead = new Promise((resolve) => (release = resolve));
  const findOne = collection.findOne.bind(collection);
  const findOneAndUpdate = collection.findOneAndUpdate.bind(collection);

  const read = vi
    .spyOn(collection, "findOne")
    .mockImplementation(async (...args) => {
      const result = await findOne(...args);
      if (++seen === reads) release();
      return result;
    });
  const write = vi
    .spyOn(collection, "findOneAndUpdate")
    .mockImplementation(async (...args) => {
      await allRead;
      return findOneAndUpdate(...args);
    });
  return () => {
    read.mockRestore();
    write.mockRestore();
  };
}

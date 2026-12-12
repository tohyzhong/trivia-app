/** Starts `n` calls of `fn(index)` in the same tick and resolves with all their results. */
export const concurrently = (n, fn) =>
  Promise.all(Array.from({ length: n }, (_, index) => fn(index)));

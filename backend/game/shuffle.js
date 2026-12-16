/**
 * A copy of `items` in uniformly random order (Fisher-Yates).
 * @template T
 * @param {readonly T[]} items
 * @param {() => number} [random] a number in [0, 1)
 * @returns {T[]}
 */
export function shuffle(items, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

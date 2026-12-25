import { useSyncExternalStore } from "react";

/** A hook that says whether the screen is narrower than `width` px. */
export const narrowerThan = (width: number) => {
  // A runtime without media queries reads as a wide screen.
  const media = () => window.matchMedia?.(`(max-width: ${width - 1}px)`);
  const subscribe = (notify: () => void) => {
    const query = media();
    query?.addEventListener("change", notify);
    return () => query?.removeEventListener("change", notify);
  };

  return function useNarrower() {
    return useSyncExternalStore(subscribe, () => media()?.matches ?? false);
  };
};

/**
 * For the parts of a page whose order or presence differs on a phone; everything else is left to
 * CSS, whose phone rules start at the same width.
 */
export const useIsPhone = narrowerThan(768);

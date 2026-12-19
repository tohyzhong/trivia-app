import { useSyncExternalStore } from "react";

// The desktop navigation needs about 1490 px for a signed-in player with the longest name a new
// account may take; below this width the menu button and its sheet stand in for it.
const NAV_BREAKPOINT = 1536;

/** A hook that says whether the screen is narrower than `width` px. */
const narrowerThan = (width: number) => {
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

/** Whether the navigation is behind its menu button: the styles follow the class this sets. */
export const useIsNavCollapsed = narrowerThan(NAV_BREAKPOINT);

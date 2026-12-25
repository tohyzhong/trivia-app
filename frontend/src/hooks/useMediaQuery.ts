import { useSyncExternalStore } from "react";

/** A hook that says whether the media query matches, following it as it changes. */
export const mediaQueryHook = (query: string) => {
  // A runtime without media queries matches none.
  const media = () => window.matchMedia?.(query);
  const subscribe = (notify: () => void) => {
    const list = media();
    list?.addEventListener("change", notify);
    return () => list?.removeEventListener("change", notify);
  };
  return function useMediaQuery() {
    return useSyncExternalStore(subscribe, () => media()?.matches ?? false);
  };
};

import { useSyncExternalStore } from "react";

// The width below which the game shell and the navigation take their phone layout.
const PHONE_QUERY = "(max-width: 767px)";

// A runtime without media queries reads as a wide screen.
const media = () => window.matchMedia?.(PHONE_QUERY);

const subscribe = (notify: () => void) => {
  const query = media();
  query?.addEventListener("change", notify);
  return () => query?.removeEventListener("change", notify);
};

/** For the parts whose order or presence differs on a phone; everything else is left to CSS. */
export const useIsPhone = () =>
  useSyncExternalStore(subscribe, () => media()?.matches ?? false);

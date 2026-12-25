import { narrowerThan } from "./useIsPhone";

// The desktop navigation needs about 1490 px for a signed-in player with the longest name a new
// account may take; below this width the menu button and its sheet stand in for it.
const NAV_BREAKPOINT = 1536;

/** Whether the navigation is behind its menu button: the styles follow the class this sets. */
export const useIsNavCollapsed = narrowerThan(NAV_BREAKPOINT);

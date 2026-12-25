// The one place a cosmetic's look is defined, keyed by catalogue id.
import type { ReactNode } from "react";
import { AURA_LOOKS } from "./auraLooks";
import { BOUGHT_AND_LEVEL_TITLES, crownTitle } from "./crestLooks";
import { PRESTIGE_FRAME_LOOKS } from "./prestigeFrameLooks";
import type { Paint } from "./shapes";
import { SHOP_FRAME_LOOKS } from "./shopFrameLooks";

type Layer = (paint: Paint) => ReactNode;

export interface FrameLook {
  name: string;
  /** What sets the frame apart, by name. */
  motif: string;
  /** The colour of the `metal` gradient. */
  metal: string;
  /** Share of black in the metal's darkest tone, where the usual one fades. */
  shade?: number;
  /** Inner and outer colour of the `halo` gradient. */
  halo?: [string, string];
  /** For a frame with an ornament of its own on top. */
  crest?: "upperRight";
  /** A light sweeps across the ring. */
  shine?: boolean;
  /** Gradients beyond `metal` and `halo`. */
  defs?: (id: (name: string) => string) => ReactNode;
  /** Layers from the bottom up; the picture lies between `ring` and `front`. */
  back?: Layer;
  /** Motifs too fine for a small avatar are in the `fine` layers. */
  fineBack?: Layer;
  base?: ReactNode;
  ring: Layer;
  front?: Layer;
  fine?: Layer;
}

export const FRAME_LOOKS: Record<string, FrameLook> = {
  ...SHOP_FRAME_LOOKS,
  ...PRESTIGE_FRAME_LOOKS
};

// Ids come from the server: only the table's own keys count.
const own = <T>(table: Record<string, T>, id: string): T | undefined =>
  Object.hasOwn(table, id) ? table[id] : undefined;

export const frameLook = (id: string = "") => own(FRAME_LOOKS, id);

export const auraLook = (id: string = "") => own(AURA_LOOKS, id);

/**
 * The titles of the endless run come by rule: one at every 100th level. Nothing caps the run, so
 * the number is held to six digits, far past what play reaches, to keep a plate within a row.
 */
export const titleLook = (id: string = "") => {
  const endless = /^title-([1-9]\d{0,3}00)$/.exec(id);
  return endless ? crownTitle(endless[1]) : own(BOUGHT_AND_LEVEL_TITLES, id);
};

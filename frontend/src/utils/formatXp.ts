/** The XP bonus as it is shown: "x1.5". */
export const xpBonus = (multiplier: number) => `x${multiplier.toFixed(1)}`;

/** "42 / 100 XP": a fraction of a point is not shown. */
export const xpOfLevel = (xp: number, xpToNext: number) =>
  `${Math.floor(xp)} / ${xpToNext} XP`;

/** "+42 XP" */
export const xpGain = (gained: number) => `+${Math.floor(gained)} XP`;

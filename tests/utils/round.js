// The server runs every round: a player picks an answer, locks it in, and the round closes when
// everyone has locked in or the clock runs out; during the intermission each player presses Ready
// and the next round opens when everyone has, or when the intermission ends.

/** Locks in the player's current pick (the button reads "Lock in" while the round is open). */
export const lockIn = (page) =>
  page.getByRole("button", { name: /^Lock in/ }).click();

/** Marks the player ready for the next round (the button reads "Ready" during the intermission). */
export const readyForNext = (page) =>
  page.getByRole("button", { name: /^Ready/ }).click();

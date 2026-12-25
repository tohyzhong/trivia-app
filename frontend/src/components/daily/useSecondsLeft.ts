import { useSocket } from "../../context/useSocket";
import { useRoundClock } from "../../hooks/useRoundClock";

const DAY_MS = 86_400_000;
// Seeded at the epoch, the clock reads near zero until the server's first answer: the browser's own
// time never stands in for it.
const UNSAMPLED = new Date(0);

/**
 * The seconds to the end (UTC) of the day `date` by the server's clock, none or fewer once it is
 * over; null until the server has told its time.
 */
export function useSecondsLeft(date: string | undefined): number | null {
  const now = useRoundClock(useSocket(), UNSAMPLED, null);
  if (!date || now < DAY_MS) return null;
  return Math.ceil((Date.parse(date) + DAY_MS - now) / 1000);
}

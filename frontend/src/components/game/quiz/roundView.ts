// What a quiz screen shows of the server's round at one instant. The server owns the clock: this only
// reads the deadlines it published and the corrected "now", and never decides when a round ends.

export interface RoundPlayer {
  ready?: boolean;
  absent?: boolean;
  extraMs?: number;
  // Out of a Last Meme Standing match: the round no longer waits for them.
  out?: boolean;
}

export interface RoundClockState {
  currentQuestion: number;
  answerRevealed: boolean;
  lastUpdate?: Date | string;
  deadlineAt?: string;
  intermissionEnd?: string | null;
  lockedCount?: number;
  readingMs?: number | null;
  playerStates: Record<string, RoundPlayer>;
}

export interface RoundView {
  revealed: boolean;
  /** The player's own cutoff has passed while the round is still open. */
  timeUp: boolean;
  /** Set while the player's own time is up and someone else's Add Time still runs. */
  waitingOn: { count: number; secondsLeft: number } | null;
  timeLeftMs: number;
  barPercent: number;
  /** The share of the bar, at its start, that is reading time; 0 with none and once revealed. */
  readingPercent: number;
  /** Set in a Quick Draw match only; null in a round with no window. */
  readingMs?: number | null;
  /** Whole seconds of the intermission left; null when the server has not published an end. */
  intermissionLeftS: number | null;
  ready: boolean;
  readyCount: number;
  lockedCount: number;
  playerCount: number;
}

const time = (value: Date | string | null | undefined) =>
  value ? new Date(value).getTime() : NaN;

const extraOf = (player?: RoundPlayer) => player?.extraMs ?? 0;

// The other players whose Add Time still runs, and when the last of them runs out.
function waitingOn(
  present: [string, RoundPlayer][],
  deadline: number,
  now: number,
  username: string
): RoundView["waitingOn"] {
  const cutoffs = present
    .filter(([name, player]) => name !== username && extraOf(player) > 0)
    .map(([, player]) => deadline + extraOf(player))
    .filter((cutoff) => cutoff > now);
  return cutoffs.length === 0
    ? null
    : {
        count: cutoffs.length,
        secondsLeft: Math.ceil((Math.max(...cutoffs) - now) / 1000)
      };
}

// The server's base cutoff of the open round; a frame that carries none falls back to the open time plus the limit.
const baseDeadline = (state: RoundClockState, timeLimitS: number) =>
  Number.isNaN(time(state.deadlineAt))
    ? time(state.lastUpdate) + timeLimitS * 1000
    : time(state.deadlineAt);

/** The server time at which this player's own answer window ends: the base cutoff plus their Add Time. */
export const ownCutoff = (
  state: RoundClockState,
  username: string,
  timeLimitS: number
) => baseDeadline(state, timeLimitS) + extraOf(state.playerStates[username]);

/** A part of the round's time as a percentage of the bar. */
const shareOf = (partMs: number | null | undefined, totalMs: number) =>
  totalMs > 0 ? Math.min(100, ((partMs ?? 0) / totalMs) * 100) : 0;

/**
 * @param now the server's time, corrected by the measured offset, in ms
 * @param timeLimitS the base time per question, used only for a frame that carries no deadline
 */
export function roundView(
  state: RoundClockState,
  now: number,
  username: string,
  timeLimitS: number
): RoundView {
  const players = Object.entries(state.playerStates);
  const present = players.filter(([, player]) => !player.absent && !player.out);
  const opened = time(state.lastUpdate);
  const deadline = baseDeadline(state, timeLimitS);
  const cutoff = ownCutoff(state, username, timeLimitS);

  const revealed = state.answerRevealed;
  const timeLeftMs = revealed ? 0 : Math.max(0, cutoff - now);
  const total = cutoff - opened;
  const barPercent =
    total > 0 ? Math.min(100, Math.max(0, (timeLeftMs / total) * 100)) : 0;

  const timeUp = !revealed && timeLeftMs === 0;
  const intermissionEnd = time(state.intermissionEnd);

  return {
    revealed,
    timeUp,
    waitingOn: timeUp ? waitingOn(present, deadline, now, username) : null,
    timeLeftMs,
    barPercent,
    readingPercent: revealed ? 0 : shareOf(state.readingMs, total),
    readingMs: state.readingMs,
    intermissionLeftS:
      revealed && !Number.isNaN(intermissionEnd)
        ? Math.ceil(Math.max(0, intermissionEnd - now) / 1000)
        : null,
    ready: state.playerStates[username]?.ready === true,
    readyCount: present.filter(([, player]) => player.ready).length,
    lockedCount: state.lockedCount ?? 0,
    playerCount: present.length
  };
}

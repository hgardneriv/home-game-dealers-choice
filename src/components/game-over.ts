/**
 * Game-over CTAs. Play again rematches a hosted table; Start a new table
 * is the escape hatch to the home create flow (not the same night).
 */

/** Home create flow. `fresh=1` skips last-table resume on web and iPhone. */
export const NEW_TABLE_HREF = '/?fresh=1';
export const NEW_TABLE_LABEL = 'Start a new table';

/** Hosted rematch — same seats, not a new night. */
export const REMATCH_PLAY_AGAIN_HINT =
  'Same table with the same players — not a new night.';

export function isFreshStartQuery(fresh: string | string[] | undefined): boolean {
  const value = Array.isArray(fresh) ? fresh[0] : fresh;
  return value === '1';
}

/** Last-table resume is skipped when the user asked for a new table. */
export function shouldResumeLastTable(
  lastGameId: string | null,
  startFresh: boolean
): boolean {
  return Boolean(lastGameId) && !startFresh;
}

import { describe, expect, it } from 'vitest';
import { isRematchTable } from '@/engine/types';
import { Table } from '@/engine/test-utils';
import {
  NEW_TABLE_HREF,
  NEW_TABLE_LABEL,
  REMATCH_PLAY_AGAIN_HINT,
  isFreshStartQuery,
  shouldResumeLastTable,
} from './game-over';

describe('game-over new-table escape hatch', () => {
  it('Start a new table goes to the home create flow, not rematch', () => {
    expect(NEW_TABLE_HREF).toBe('/?fresh=1');
    expect(NEW_TABLE_HREF.startsWith('/game/')).toBe(false);
    expect(NEW_TABLE_LABEL).toBe('Start a new table');
  });

  it('hosted Play again copy says same table and same players, not a new night', () => {
    expect(REMATCH_PLAY_AGAIN_HINT.toLowerCase()).toContain('same table');
    expect(REMATCH_PLAY_AGAIN_HINT.toLowerCase()).toContain('same players');
    expect(REMATCH_PLAY_AGAIN_HINT.toLowerCase()).toContain('not a new night');
  });

  it('fresh=1 is the create-flow flag; anything else is a normal home visit', () => {
    expect(isFreshStartQuery('1')).toBe(true);
    expect(isFreshStartQuery(['1'])).toBe(true);
    expect(isFreshStartQuery(undefined)).toBe(false);
    expect(isFreshStartQuery('0')).toBe(false);
    expect(isFreshStartQuery(['0'])).toBe(false);
  });

  it('skips last-table resume when starting fresh', () => {
    expect(shouldResumeLastTable('abc123', true)).toBe(false);
    expect(shouldResumeLastTable('abc123', false)).toBe(true);
    expect(shouldResumeLastTable(null, false)).toBe(false);
    expect(shouldResumeLastTable(null, true)).toBe(false);
  });

  it('host-ended night is still a rematch table (escape hatch is UI, not a rule change)', () => {
    const t = new Table(2, { config: { topUps: 0 } });
    t.start();
    t.apply({ type: 'endGame', byId: 'p0' });
    expect(t.state.endedReason).toBe('host');
    expect(t.state.phase).toBe('ended');
    expect(isRematchTable(t.state)).toBe(true);
  });
});

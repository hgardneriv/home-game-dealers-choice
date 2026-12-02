import { describe, expect, it } from 'vitest';
import {
  SEEN_TTL_SECONDS,
  createMemoryStatsKV,
  createRedisStatsKV,
  normalizeHgetall,
  setnxSucceeded,
  statsKey,
  type StatsRedis,
} from './stats-store';
import { persistStatsDeltas, readStatsSnapshot, type StatsDelta } from './stats';

describe('normalizeHgetall', () => {
  it('turns a flat Redis/Upstash HGETALL array into a field map', () => {
    expect(
      normalizeHgetall(['handsPlayed', '4', 'v:holdem', '3', 'made:holdem:pair', '2'])
    ).toEqual({
      handsPlayed: '4',
      'v:holdem': '3',
      'made:holdem:pair': '2',
    });
  });

  it('keeps an already-parsed object', () => {
    expect(normalizeHgetall({ handsPlayed: 4, 'v:guts': 1 })).toEqual({
      handsPlayed: '4',
      'v:guts': '1',
    });
  });

  it('empty / null is an empty map', () => {
    expect(normalizeHgetall(null)).toEqual({});
    expect(normalizeHgetall([])).toEqual({});
    expect(normalizeHgetall('nope')).toEqual({});
  });
});

describe('setnxSucceeded', () => {
  it('accepts OK / true / 1 from Upstash SET NX', () => {
    expect(setnxSucceeded('OK')).toBe(true);
    expect(setnxSucceeded(true)).toBe(true);
    expect(setnxSucceeded(1)).toBe(true);
    expect(setnxSucceeded('1')).toBe(true);
    expect(setnxSucceeded(null)).toBe(false);
    expect(setnxSucceeded(0)).toBe(false);
  });
});

describe('statsKey', () => {
  it('stays under dc:stats: and never the Hold\'em prefix', () => {
    expect(statsKey('house')).toBe('dc:stats:house');
    expect(statsKey('player:Ada')).toBe('dc:stats:player:Ada');
    expect(statsKey('seen:h:g:1')).toBe('dc:stats:seen:h:g:1');
    expect(statsKey('house').startsWith('dc:stats:')).toBe(true);
    expect(statsKey('house').startsWith('stats:')).toBe(false);
    expect(statsKey('seen:h:g:1').startsWith('stats:')).toBe(false);
  });
});

describe('SEEN_TTL_SECONDS', () => {
  it('is 48 hours, longer than the 24h game-key TTL', () => {
    expect(SEEN_TTL_SECONDS).toBe(48 * 60 * 60);
    expect(SEEN_TTL_SECONDS).toBeGreaterThan(24 * 60 * 60);
  });
});

/**
 * Fake Upstash REST client: HGETALL returns the raw flat array you get when
 * automatic deserialization is skipped. The page must still see the counts.
 */
function flatHgetallRedis(): StatsRedis {
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Set<string>>();
  const strings = new Map<string, string>();
  return {
    async hincrby(key, field, n) {
      const hash = hashes.get(key) ?? {};
      hash[field] = String((Number(hash[field] ?? 0) || 0) + n);
      hashes.set(key, hash);
    },
    async hset(key, fields) {
      const hash = hashes.get(key) ?? {};
      Object.assign(hash, fields);
      hashes.set(key, hash);
    },
    async hgetall(key) {
      const hash = hashes.get(key) ?? {};
      return Object.entries(hash).flat();
    },
    async sadd(key, member) {
      const set = sets.get(key) ?? new Set();
      set.add(member);
      sets.set(key, set);
    },
    async smembers(key) {
      return [...(sets.get(key) ?? [])];
    },
    async set(key, value, opts) {
      if (opts.nx && strings.has(key)) return null;
      strings.set(key, value);
      return 'OK';
    },
  };
}

function handDelta(fingerprint: string): StatsDelta {
  return {
    gameId: 'live',
    hand: {
      fingerprint,
      variant: 'holdem',
      actors: [
        {
          id: 'u_x',
          name: 'Harry',
          isBot: false,
          won: true,
          calls: 2,
          made: { game: 'holdem', kind: 'pair' },
        },
        { id: 'bot', name: 'Lucky Lou', isBot: true, won: false, calls: 0 },
      ],
    },
  };
}

/** Fake Redis that records SET NX EX and never expires hashes. */
function recordingTtlRedis(clock: { now: number }) {
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Set<string>>();
  const strings = new Map<string, { value: string; expiresAt: number }>();
  const setCalls: { key: string; value: string; opts: { nx: true; ex: number } }[] = [];
  const hashCommands: string[] = [];
  const redis: StatsRedis & {
    setCalls: typeof setCalls;
    hashCommands: typeof hashCommands;
  } = {
    setCalls,
    hashCommands,
    async hincrby(key, field, n) {
      hashCommands.push(`hincrby:${key}`);
      const hash = hashes.get(key) ?? {};
      hash[field] = String((Number(hash[field] ?? 0) || 0) + n);
      hashes.set(key, hash);
    },
    async hset(key, fields) {
      hashCommands.push(`hset:${key}`);
      const hash = hashes.get(key) ?? {};
      Object.assign(hash, fields);
      hashes.set(key, hash);
    },
    async hgetall(key) {
      const hash = hashes.get(key) ?? {};
      return Object.entries(hash).flat();
    },
    async sadd(key, member) {
      hashCommands.push(`sadd:${key}`);
      const set = sets.get(key) ?? new Set();
      set.add(member);
      sets.set(key, set);
    },
    async smembers(key) {
      return [...(sets.get(key) ?? [])];
    },
    async set(key, value, opts) {
      setCalls.push({ key, value, opts });
      const existing = strings.get(key);
      if (opts.nx && existing && existing.expiresAt > clock.now) return null;
      strings.set(key, { value, expiresAt: clock.now + opts.ex });
      return 'OK';
    },
  };
  return redis;
}

describe('Redis stats through a flat HGETALL', () => {
  it('persisted house counts survive a flat-array HGETALL read', async () => {
    const kv = createRedisStatsKV(flatHgetallRedis());
    const delta: StatsDelta = {
      gameId: 'live',
      hand: {
        fingerprint: 'h:live:1:holdem:1:1',
        variant: 'holdem',
        actors: [
          {
            id: 'u_x',
            name: 'Harry',
            isBot: false,
            won: true,
            calls: 2,
            made: { game: 'holdem', kind: 'pair' },
          },
          { id: 'bot', name: 'Lucky Lou', isBot: true, won: false, calls: 0 },
        ],
      },
    };
    await persistStatsDeltas([delta], kv);
    const snap = await readStatsSnapshot(kv);
    expect(snap.house.handsPlayed).toBe(1);
    expect(snap.house.variants.holdem).toBe(1);
    expect(snap.house.made.holdem?.pair).toBe(1);
    expect(snap.players).toEqual([
      expect.objectContaining({ id: 'Harry', name: 'Harry', hands: 1, wins: 1, calls: 2 }),
    ]);
    expect(snap.bots[0]).toMatchObject({ name: 'Lucky Lou', calls: 0, hands: 1, wins: 0 });
    const raw = await kv.hgetall(statsKey('house'));
    expect(raw['made:holdem:pair']).toBe('1');
    expect(raw.pair).toBeUndefined();
  });
});

describe('seen-key TTL (SET NX EX)', () => {
  it('passes 48h EX on SET NX and never expires leaderboard hashes', async () => {
    const clock = { now: 1_000 };
    const redis = recordingTtlRedis(clock);
    const kv = createRedisStatsKV(redis);
    await persistStatsDeltas(
      [
        handDelta('h:live:1:holdem:1:1'),
        {
          gameId: 'live',
          gameEnd: {
            fingerprint: 'g:live:9:1:humansOut:bot',
            winnerId: 'bot',
            players: [
              { id: 'u_x', name: 'Harry', isBot: false, seated: true },
              { id: 'bot', name: 'Lucky Lou', isBot: true, seated: true },
            ],
          },
        },
      ],
      kv
    );

    expect(redis.setCalls).toHaveLength(2);
    for (const call of redis.setCalls) {
      expect(call.value).toBe('1');
      expect(call.opts).toEqual({ nx: true, ex: SEEN_TTL_SECONDS });
      expect(call.opts.ex).toBe(48 * 60 * 60);
      expect(call.key.startsWith('dc:stats:seen:')).toBe(true);
      expect(call.key.startsWith('stats:seen:')).toBe(false);
    }
    expect(redis.setCalls.map((c) => c.key)).toEqual([
      statsKey('seen:h:live:1:holdem:1:1'),
      statsKey('seen:g:live:9:1:humansOut:bot'),
    ]);

    expect(redis.hashCommands.length).toBeGreaterThan(0);
    expect(redis.hashCommands.some((c) => c.startsWith('hincrby:dc:stats:house'))).toBe(true);
    expect(redis.hashCommands.some((c) => c.startsWith('hset:dc:stats:player:'))).toBe(true);
    expect(redis.hashCommands.some((c) => c.startsWith('sadd:dc:stats:'))).toBe(true);
    expect(redis.hashCommands.every((c) => !c.includes(':seen:'))).toBe(true);
  });

  it('still dedupes a retry while the seen key is live', async () => {
    const clock = { now: 0 };
    const kv = createRedisStatsKV(recordingTtlRedis(clock));
    const delta = handDelta('h:live:1:holdem:1:1');
    await persistStatsDeltas([delta], kv);
    await persistStatsDeltas([delta], kv);
    expect((await readStatsSnapshot(kv)).house.handsPlayed).toBe(1);
  });

  it('counts the same fingerprint again after the 48h seen TTL', async () => {
    const clock = { now: 0 };
    const kv = createRedisStatsKV(recordingTtlRedis(clock));
    const delta = handDelta('h:live:1:holdem:1:1');
    await persistStatsDeltas([delta], kv);
    clock.now += SEEN_TTL_SECONDS - 1;
    await persistStatsDeltas([delta], kv);
    expect((await readStatsSnapshot(kv)).house.handsPlayed).toBe(1);
    clock.now += 1;
    await persistStatsDeltas([delta], kv);
    expect((await readStatsSnapshot(kv)).house.handsPlayed).toBe(2);
  });

  it('memory SETNX expires on the same 48h clock', async () => {
    let now = 1_000_000;
    const kv = createMemoryStatsKV(() => now);
    const delta = handDelta('h:mem:1:holdem:1:1');
    await persistStatsDeltas([delta], kv);
    await persistStatsDeltas([delta], kv);
    expect((await readStatsSnapshot(kv)).house.handsPlayed).toBe(1);
    now += SEEN_TTL_SECONDS * 1000 - 1;
    await persistStatsDeltas([delta], kv);
    expect((await readStatsSnapshot(kv)).house.handsPlayed).toBe(1);
    now += 1;
    await persistStatsDeltas([delta], kv);
    expect((await readStatsSnapshot(kv)).house.handsPlayed).toBe(2);
  });
});

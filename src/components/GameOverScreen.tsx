'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import type { GameApi } from '@/hooks/useGame';
import { isRematchTable } from '@/engine/types';
import { isNative, leaveToAppHome } from '@/hooks/native';
import {
  NEW_TABLE_HREF,
  NEW_TABLE_LABEL,
  REMATCH_PLAY_AGAIN_HINT,
} from './game-over';

const MEDALS = ['🥇', '🥈', '🥉'];

/** Capacitor does not appear after first paint — no subscription needed. */
function subscribeNative() {
  return () => {};
}

/**
 * Home create flow. Web: App Router link. iPhone: full assign so WKWebView
 * unloads the ended table (Next.js Link is often a no-op there).
 */
function HomeCreateLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const native = useSyncExternalStore(subscribeNative, isNative, () => false);
  if (native) {
    return (
      <button type="button" className={className} onClick={() => leaveToAppHome(NEW_TABLE_HREF)}>
        {children}
      </button>
    );
  }
  return (
    <Link href={NEW_TABLE_HREF} className={className}>
      {children}
    </Link>
  );
}

/** Full-screen final standings, shown when the game ends (host or last-player-standing). */
export function GameOverScreen({ game }: { game: GameApi }) {
  const state = game.state!;
  const buyIn = state.config.startingStack;
  const standings = Object.values(state.players)
    .filter((p) => p.status === 'seated' || p.status === 'away' || p.status === 'busted')
    .sort((a, b) => b.stack - a.stack);
  const winner = standings[0];
  const anyTopUps = standings.some((p) => p.topUpsUsed > 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rematch = isRematchTable(state);

  const playAgainClass =
    'w-full rounded-xl bg-emerald-600 px-4 py-3 text-center font-semibold text-white shadow-lg active:scale-95 disabled:opacity-40';

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-zinc-950 p-6 text-white">
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="flex w-full max-w-md flex-col items-center gap-6"
      >
        <div className="text-center">
          <div className="text-5xl">
            {state.endedReason === 'host' ? '🛑' : state.endedReason === 'humansOut' ? '💸' : '🏆'}
          </div>
          <h1 className="mt-3 text-2xl font-bold">
            {state.endedReason === 'host'
              ? 'The host ended the game'
              : state.endedReason === 'humansOut'
                ? 'Out of chips — game over'
                : `${winner?.name ?? 'Someone'} takes it all!`}
          </h1>
          <p className="mt-1 text-sm text-white/60">
            Final count after {state.hand ? `${state.hand.handNo} hands` : 'the session'} · buy-in
            ${buyIn}
            {anyTopUps ? ' + top-ups' : ''}
          </p>
        </div>

        <div className="w-full overflow-hidden rounded-2xl border border-white/10 bg-white/5">
          {standings.map((p, i) => {
            // Net against everything they put in, not just the first buy-in.
            const net = p.stack - p.totalBuyIn;
            const isYou = p.id === state.yourId;
            return (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.15 + i * 0.08 }}
                className={`flex items-center gap-3 border-b border-white/5 px-4 py-3 last:border-b-0 ${
                  isYou ? 'bg-emerald-500/10' : ''
                }`}
              >
                <span className="w-7 text-center text-lg">{MEDALS[i] ?? `${i + 1}.`}</span>
                <span className="flex-1 truncate font-medium">
                  {p.isBot ? '🤖 ' : ''}
                  {p.name}
                  {isYou && <span className="ml-1 text-xs text-emerald-300">you</span>}
                </span>
                <span className="font-bold text-amber-300">${p.stack}</span>
                <span
                  className={`w-14 text-right text-sm font-semibold ${
                    net > 0 ? 'text-emerald-400' : net < 0 ? 'text-red-400' : 'text-white/40'
                  }`}
                >
                  {net > 0 ? `+$${net}` : net < 0 ? `−$${-net}` : '±$0'}
                </span>
              </motion.div>
            );
          })}
        </div>

        <div className="flex w-full flex-col items-center gap-2">
          {rematch ? (
            <>
              <button
                className={playAgainClass}
                disabled={busy}
                onClick={async () => {
                  if (busy) return;
                  setBusy(true);
                  setError(null);
                  const err = await game.act('playAgain');
                  if (err) setError(err);
                  setBusy(false);
                }}
              >
                🃏 Play again
              </button>
              <p className="text-center text-xs text-white/50">{REMATCH_PLAY_AGAIN_HINT}</p>
            </>
          ) : (
            <HomeCreateLink className={playAgainClass}>🃏 Play again</HomeCreateLink>
          )}
          {error && <p className="text-center text-sm text-red-400">{error}</p>}
          <HomeCreateLink className="mt-1 text-center text-sm text-white/50 underline underline-offset-2">
            {NEW_TABLE_LABEL}
          </HomeCreateLink>
        </div>
      </motion.div>
    </main>
  );
}

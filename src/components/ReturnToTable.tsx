'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { clearLastGameId, useLastGameId } from '@/hooks/lastGame';
import { shouldResumeLastTable } from './game-over';

/**
 * Resume link for the last table. Play Now and the create form stay on the page.
 * `startFresh` (from `/?fresh=1`) hides the link and clears the saved id so
 * game-over opens the create flow on the web and in iPhone WKWebView instead
 * of bouncing back to an ended table.
 */
export function ReturnToTable({ startFresh = false }: { startFresh?: boolean }) {
  const gameId = useLastGameId();
  const resume = shouldResumeLastTable(gameId, startFresh);

  useEffect(() => {
    if (startFresh) clearLastGameId();
  }, [startFresh]);

  if (!resume || !gameId) return null;
  return (
    <Link
      href={`/game/${gameId}`}
      className="block text-center text-sm font-medium text-emerald-700 underline dark:text-emerald-400"
    >
      Return to table
    </Link>
  );
}

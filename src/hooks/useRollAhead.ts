"use client";

import { useCallback, useEffect, useRef } from "react";
import { warmPortrait } from "@/lib/portraits";
import { type DrawnAhead, drawAhead, takeRoll } from "@/lib/roll";

/**
 * Draws the next roll while the current one is on screen and warms its
 * portrait in idle time, so a reroll is instant without fetching every
 * portrait up front. Returns the function that makes a roll: it uses the
 * draw made ahead when the pool and rule are still the same (see
 * `lib/roll.ts`), and a new draw otherwise.
 *
 * `round` must change with every roll, including one that lands on the same
 * agent again, so each roll gets a fresh draw ahead. Nothing is drawn ahead
 * while `warm` is false, as when portraits are hidden.
 */
export function useRollAhead<T extends { key: string }>(
  pool: readonly T[],
  previousKey: string | null,
  nonRepeating: boolean,
  { warm, round }: { warm: boolean; round: number },
): () => T | null {
  const ahead = useRef<DrawnAhead<T> | null>(null);

  useEffect(() => {
    ahead.current = null;
    if (!warm || previousKey === null) return;
    ahead.current = drawAhead(pool, previousKey, nonRepeating);
    if (!ahead.current) return;
    return warmPortrait(ahead.current.agent.key);
  }, [pool, previousKey, nonRepeating, warm, round]);

  return useCallback(() => {
    const agent = takeRoll(ahead.current, pool, previousKey, nonRepeating);
    // Used once: the next roll is drawn when this one lands.
    ahead.current = null;
    return agent;
  }, [pool, previousKey, nonRepeating]);
}

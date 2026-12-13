/**
 * Picking a random agent, and picking the next one ahead of time.
 *
 * The next roll is drawn as soon as the current one is on screen, so its
 * portrait can be fetched while the visitor looks at this one and a reroll
 * shows it at once. A draw made ahead is only used if nothing it depended on
 * has changed since: otherwise a new one is drawn, so the odds are always
 * those of a roll made at the moment of the click.
 */

/**
 * A random member of `pool`, never `previousKey` again when `nonRepeating`
 * and there is anyone else. Null for an empty pool.
 */
export function pickFrom<T extends { key: string }>(
  pool: readonly T[],
  previousKey: string | null | undefined,
  nonRepeating: boolean,
  random: () => number = Math.random,
): T | null {
  if (pool.length === 0) return null;
  const candidates =
    nonRepeating && previousKey && pool.length > 1
      ? pool.filter((agent) => agent.key !== previousKey)
      : pool;
  return candidates[Math.floor(random() * candidates.length)];
}

/**
 * Everything a roll's odds depend on, as one comparable string: the pool, and
 * the agent it may not repeat when that rule applies.
 */
export function rollBasis(
  pool: readonly { key: string }[],
  previousKey: string | null | undefined,
  nonRepeating: boolean,
): string {
  const excluded = nonRepeating && pool.length > 1 ? (previousKey ?? "") : "";
  return `${pool.map((agent) => agent.key).join(",")}|${excluded}`;
}

/** A roll drawn ahead, with what it was drawn from. */
export interface DrawnAhead<T> {
  basis: string;
  agent: T;
}

/** Draws the roll after `previousKey`, to be kept for {@link takeRoll}. */
export function drawAhead<T extends { key: string }>(
  pool: readonly T[],
  previousKey: string | null | undefined,
  nonRepeating: boolean,
  random: () => number = Math.random,
): DrawnAhead<T> | null {
  const agent = pickFrom(pool, previousKey, nonRepeating, random);
  if (!agent) return null;
  return { basis: rollBasis(pool, previousKey, nonRepeating), agent };
}

/**
 * The roll to make now: the one drawn ahead if it was drawn from exactly this
 * pool and rule, or a new draw.
 */
export function takeRoll<T extends { key: string }>(
  ahead: DrawnAhead<T> | null,
  pool: readonly T[],
  previousKey: string | null | undefined,
  nonRepeating: boolean,
  random: () => number = Math.random,
): T | null {
  if (ahead && ahead.basis === rollBasis(pool, previousKey, nonRepeating)) {
    return ahead.agent;
  }
  return pickFrom(pool, previousKey, nonRepeating, random);
}

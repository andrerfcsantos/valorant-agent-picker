import { whenIdle } from "@/lib/idle";

/**
 * Agent portraits are one small file each. The result shows one at a time,
 * so a single 15–25 KB file beats a sheet of every agent (433 KB, and 14 MB
 * of pixels once decoded) that the page used to fetch for it.
 */

/** Every portrait is a square of this many pixels. */
export const PORTRAIT_SIZE = 350;

export function portraitSrc(agentKey: string): string {
  return `/imgs/agents/portraits/${agentKey}.webp`;
}

const warmed = new Set<string>();

/**
 * Fetches and decodes a portrait ahead of being shown, so it appears at once
 * when it is. Idle time by default, or straight away with `{ now: true }`
 * for one the visitor is about to ask for. Each portrait is warmed once per
 * page load; the browser's caches keep it after that. Returns a function
 * that cancels the warm-up if it has not started.
 */
export function warmPortrait(
  agentKey: string,
  { now = false }: { now?: boolean } = {},
): () => void {
  const src = portraitSrc(agentKey);
  if (warmed.has(src)) return () => {};
  const warm = () => {
    if (warmed.has(src)) return;
    warmed.add(src);
    const image = new Image();
    image.decoding = "async";
    image.src = src;
    // Decoding is what would otherwise happen as it is shown. A failure only
    // means it is fetched again then.
    image.decode().catch(() => warmed.delete(src));
  };
  if (now) {
    warm();
    return () => {};
  }
  return whenIdle(warm);
}

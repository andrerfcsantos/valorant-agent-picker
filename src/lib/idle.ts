/**
 * Runs `task` once the browser has a moment to spare, or after `timeout` ms
 * at the latest. Where there is no `requestIdleCallback` (Safari), a plain
 * timer stands in. Returns a function that cancels the task if it has not
 * run yet.
 */
export function whenIdle(
  task: () => void,
  { timeout = 2000, fallbackDelay = 200 } = {},
): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(() => task(), { timeout });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = window.setTimeout(task, fallbackDelay);
  return () => window.clearTimeout(handle);
}

/**
 * A write that waits for its value to sit still. Each `schedule` replaces the
 * pending value and restarts the wait, so a burst of edits ends in one write
 * of the last value. The members are plain functions, safe to pass as
 * listeners. `flush` writes the pending value now, for when the page
 * is going away; `cancel` drops it.
 */
export interface DebouncedWrite<T> {
  schedule: (value: T) => void;
  flush: () => void;
  cancel: () => void;
}

export function debouncedWrite<T>(
  write: (value: T) => void,
  delay: number,
): DebouncedWrite<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { value: T } | null = null;

  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const flush = () => {
    clear();
    if (!pending) return;
    const { value } = pending;
    pending = null;
    write(value);
  };

  return {
    schedule: (value) => {
      clear();
      pending = { value };
      timer = setTimeout(flush, delay);
    },
    flush,
    cancel: () => {
      clear();
      pending = null;
    },
  };
}

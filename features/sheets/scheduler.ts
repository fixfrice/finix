/** 'retry' asks for another run later; 'done' covers both success and "waiting for the user". */
export type RunResult = 'done' | 'retry';

/**
 * Decides when to sync: after a pause in changes, one run at a time, with growing delays while runs
 * ask to be retried. A run requested during another one starts right after it, so the last change
 * is never missed.
 */
export function createSyncScheduler(
  run: () => Promise<RunResult>,
  { debounceMs, retryMs }: { debounceMs: number; retryMs: number[] }
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let requested = false;
  let failures = 0;

  function schedule(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(runNow, ms);
  }

  async function drain() {
    let result: RunResult = 'done';
    try {
      while (requested) {
        requested = false;
        result = await run();
      }
    } finally {
      running = null;
    }
    if (result === 'retry') schedule(retryMs[Math.min(failures++, retryMs.length - 1)]);
    else failures = 0;
  }

  /** Resolves when everything requested so far has run. */
  function runNow(): Promise<void> {
    clearTimeout(timer);
    requested = true;
    running ??= drain();
    return running;
  }

  return { changed: () => schedule(debounceMs), runNow, stop: () => clearTimeout(timer) };
}

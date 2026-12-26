import { createSyncScheduler, type RunResult } from '../scheduler';

const options = { debounceMs: 5_000, retryMs: [30_000, 60_000, 300_000] };

describe('createSyncScheduler', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('turns a burst of changes into one run, after the last of them', async () => {
    const run = jest.fn(async (): Promise<RunResult> => 'done');
    const scheduler = createSyncScheduler(run, options);
    for (let i = 0; i < 10; i++) {
      scheduler.changed();
      await jest.advanceTimersByTimeAsync(1_000);
    }
    expect(run).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(4_000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('never overlaps runs, and runs once more for changes made meanwhile', async () => {
    const finish: (() => void)[] = [];
    const run = jest.fn(() => new Promise<RunResult>((resolve) => finish.push(() => resolve('done'))));
    const scheduler = createSyncScheduler(run, options);
    let settled = false;
    void scheduler.runNow().then(() => (settled = true));
    scheduler.changed();
    await jest.advanceTimersByTimeAsync(5_000);
    void scheduler.runNow();
    expect(run).toHaveBeenCalledTimes(1);

    finish[0]();
    await jest.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    expect(settled).toBe(false);

    finish[1]();
    await jest.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('retries with growing delays and starts over after a success', async () => {
    let result: RunResult = 'retry';
    const run = jest.fn(async () => result);
    const scheduler = createSyncScheduler(run, options);
    await scheduler.runNow();
    let calls = 1;
    for (const delay of [30_000, 60_000, 300_000, 300_000]) {
      await jest.advanceTimersByTimeAsync(delay - 1);
      expect(run).toHaveBeenCalledTimes(calls);
      await jest.advanceTimersByTimeAsync(1);
      expect(run).toHaveBeenCalledTimes(++calls);
    }

    result = 'done';
    await scheduler.runNow();
    result = 'retry';
    await scheduler.runNow();
    calls += 2;
    await jest.advanceTimersByTimeAsync(30_000);
    expect(run).toHaveBeenCalledTimes(calls + 1);
  });

  it('does not repeat a finished run, and stop() cancels a planned one', async () => {
    const run = jest.fn(async (): Promise<RunResult> => 'done');
    const scheduler = createSyncScheduler(run, options);
    await scheduler.runNow();
    scheduler.changed();
    scheduler.stop();
    await jest.advanceTimersByTimeAsync(1_000_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

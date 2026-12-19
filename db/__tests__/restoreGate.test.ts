import { isRestoring, whileRestoring } from '../restoreGate';

describe('whileRestoring', () => {
  it('pauses background work for the restore and resumes it after', async () => {
    let duringRestore: boolean | null = null;
    const result = await whileRestoring(async () => {
      duringRestore = isRestoring();
      return 'restored';
    });
    expect(result).toBe('restored');
    expect(duringRestore).toBe(true);
    expect(isRestoring()).toBe(false);
  });

  it('resumes background work when the restore fails', async () => {
    await expect(
      whileRestoring(async () => {
        throw new Error('destination database is in use');
      })
    ).rejects.toThrow('destination database is in use');
    expect(isRestoring()).toBe(false);
  });

  it('refuses a second restore while one is running', async () => {
    let finish!: () => void;
    const first = whileRestoring(() => new Promise<void>((resolve) => (finish = resolve)));
    await expect(whileRestoring(async () => {})).rejects.toThrow('A restore is already running');
    expect(isRestoring()).toBe(true);
    finish();
    await first;
    expect(isRestoring()).toBe(false);
  });
});

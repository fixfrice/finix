import {
  stripFileScheme,
  dirname,
  basename,
  decideImportAction,
  runSafeReplaceSequence,
  type SafeReplaceOperations,
} from '../backupLogic';

describe('decideImportAction', () => {
  it('rejects when the picked file has more migrations than the app bundles', () => {
    expect(decideImportAction(5, 3)).toBe('reject-newer');
  });

  it('proceeds when the picked file has fewer migrations than the app bundles', () => {
    expect(decideImportAction(2, 3)).toBe('proceed');
  });

  it('proceeds when the picked file has exactly as many migrations as the app bundles', () => {
    expect(decideImportAction(3, 3)).toBe('proceed');
  });

  it('proceeds for the zero/zero edge case', () => {
    expect(decideImportAction(0, 0)).toBe('proceed');
  });
});

describe('stripFileScheme', () => {
  it('strips a standard triple-slash file URI down to a bare path', () => {
    expect(stripFileScheme('file:///data/user/0/host.exp.exponent/cache/backup.db')).toBe(
      '/data/user/0/host.exp.exponent/cache/backup.db'
    );
  });

  it('leaves an already-bare path unchanged', () => {
    expect(stripFileScheme('/data/user/0/host.exp.exponent/databases/fnix.db')).toBe(
      '/data/user/0/host.exp.exponent/databases/fnix.db'
    );
  });

  it('leaves a non-file scheme (e.g. content://) unchanged', () => {
    expect(stripFileScheme('content://com.android.providers.downloads.documents/document/123')).toBe(
      'content://com.android.providers.downloads.documents/document/123'
    );
  });

  it('handles an empty string', () => {
    expect(stripFileScheme('')).toBe('');
  });

  it('only strips the leading occurrence of the scheme', () => {
    expect(stripFileScheme('file:///a/file://not-a-scheme-here')).toBe('/a/file://not-a-scheme-here');
  });
});

describe('dirname / basename', () => {
  it('returns an empty dirname and the whole string as basename when there is no separator', () => {
    expect(dirname('noslashhere.db')).toBe('');
    expect(basename('noslashhere.db')).toBe('noslashhere.db');
  });

  it('handles a trailing slash by treating everything after it as an empty basename', () => {
    expect(dirname('/a/b/')).toBe('/a/b');
    expect(basename('/a/b/')).toBe('');
  });

  it('handles a path ending in a bare dot', () => {
    expect(dirname('/a/b/.')).toBe('/a/b');
    expect(basename('/a/b/.')).toBe('.');
  });

  it('handles a realistic multi-dot database filename', () => {
    const path = '/data/user/0/host.exp.exponent/databases/fnix.db.import-safety-backup';
    expect(dirname(path)).toBe('/data/user/0/host.exp.exponent/databases');
    expect(basename(path)).toBe('fnix.db.import-safety-backup');
  });
});

describe('runSafeReplaceSequence', () => {
  function createOps(order: string[], failing?: keyof SafeReplaceOperations, error?: Error): SafeReplaceOperations {
    const make = (name: keyof SafeReplaceOperations) =>
      jest.fn(async () => {
        order.push(name);
        if (name === failing) {
          throw error ?? new Error(`${name} failed`);
        }
      });

    return {
      backupCurrentToSafety: make('backupCurrentToSafety'),
      replaceLiveWithPicked: make('replaceLiveWithPicked'),
      migrateLive: make('migrateLive'),
      restoreFromSafety: make('restoreFromSafety'),
      deleteSafety: make('deleteSafety'),
    };
  }

  it('resolves with what migrateLive returned, after the safety file is deleted', async () => {
    const order: string[] = [];
    const violations = [{ table: 'transactions', rowid: 1, parent: 'accounts', fkid: 0 }];
    const ops = {
      ...createOps(order),
      migrateLive: jest.fn(async () => {
        order.push('migrateLive');
        return violations;
      }),
    };

    await expect(runSafeReplaceSequence(ops)).resolves.toBe(violations);
    expect(order.at(-1)).toBe('deleteSafety');
  });

  it('happy path: calls every step in order and never touches restoreFromSafety', async () => {
    const order: string[] = [];
    const ops = createOps(order);

    await runSafeReplaceSequence(ops);

    expect(order).toEqual(['backupCurrentToSafety', 'replaceLiveWithPicked', 'migrateLive', 'deleteSafety']);
    expect(ops.restoreFromSafety).not.toHaveBeenCalled();
  });

  it('backupCurrentToSafety throwing: propagates the error and calls nothing else (nothing to roll back yet)', async () => {
    const order: string[] = [];
    const original = new Error('cannot create safety backup');
    const ops = createOps(order, 'backupCurrentToSafety', original);

    await expect(runSafeReplaceSequence(ops)).rejects.toBe(original);

    expect(order).toEqual(['backupCurrentToSafety']);
    expect(ops.replaceLiveWithPicked).not.toHaveBeenCalled();
    expect(ops.migrateLive).not.toHaveBeenCalled();
    expect(ops.restoreFromSafety).not.toHaveBeenCalled();
    expect(ops.deleteSafety).not.toHaveBeenCalled();
  });

  it('replaceLiveWithPicked throwing: rolls back via restoreFromSafety + deleteSafety, skips migrateLive', async () => {
    const order: string[] = [];
    const original = new Error('backup API copy failed');
    const ops = createOps(order, 'replaceLiveWithPicked', original);

    await expect(runSafeReplaceSequence(ops)).rejects.toBe(original);

    expect(order).toEqual(['backupCurrentToSafety', 'replaceLiveWithPicked', 'restoreFromSafety', 'deleteSafety']);
    expect(ops.migrateLive).not.toHaveBeenCalled();
  });

  it('migrateLive throwing: rolls back via restoreFromSafety + deleteSafety', async () => {
    const order: string[] = [];
    const original = new Error('migration failed on restored data');
    const ops = createOps(order, 'migrateLive', original);

    await expect(runSafeReplaceSequence(ops)).rejects.toBe(original);

    expect(order).toEqual([
      'backupCurrentToSafety',
      'replaceLiveWithPicked',
      'migrateLive',
      'restoreFromSafety',
      'deleteSafety',
    ]);
  });

  it('deleteSafety throwing after a successful replace+migrate: propagates the error WITHOUT rolling back', async () => {
    const order: string[] = [];
    const original = new Error('could not delete safety file');
    const ops = createOps(order, 'deleteSafety', original);

    await expect(runSafeReplaceSequence(ops)).rejects.toBe(original);

    expect(order).toEqual(['backupCurrentToSafety', 'replaceLiveWithPicked', 'migrateLive', 'deleteSafety']);
    expect(ops.restoreFromSafety).not.toHaveBeenCalled();
  });
});

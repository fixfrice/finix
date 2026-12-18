// Pure/injectable decision logic for the backup feature, deliberately kept free of any
// expo-sqlite/expo-file-system/react-native imports so it can be unit-tested with plain
// ts-jest -- no RN preset, no native mocking. The native call sites live in backup.ts.

export function stripFileScheme(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
}

export function dirname(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

export function basename(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? path : path.slice(idx + 1);
}

export type ImportAction = 'reject-newer' | 'proceed';

export function decideImportAction(
  pickedMigrationCount: number,
  bundledMigrationCount: number
): ImportAction {
  return pickedMigrationCount > bundledMigrationCount ? 'reject-newer' : 'proceed';
}

export type SafeReplaceOperations<T = void> = {
  backupCurrentToSafety: () => Promise<void>;
  replaceLiveWithPicked: () => Promise<void>;
  migrateLive: () => Promise<T>;
  restoreFromSafety: () => Promise<void>;
  deleteSafety: () => Promise<void>;
};

/**
 * Sequencing for a safe database replace: back up the current live db first, then attempt the
 * replace + migrate. If either of those fails, restore from the safety backup and rethrow. The
 * final cleanup delete sits outside the try deliberately: once replace+migrate have succeeded,
 * a failure to delete the now-unneeded safety file must not trigger a rollback of data that is
 * already correctly in place. Resolves with what migrateLive returned.
 */
export async function runSafeReplaceSequence<T>(ops: SafeReplaceOperations<T>): Promise<T> {
  await ops.backupCurrentToSafety();

  let migrated: T;
  try {
    await ops.replaceLiveWithPicked();
    migrated = await ops.migrateLive();
  } catch (e) {
    await ops.restoreFromSafety();
    await ops.deleteSafety();
    throw e;
  }

  await ops.deleteSafety();
  return migrated;
}

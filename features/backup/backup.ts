import { Alert } from 'react-native';
import {
  openDatabaseSync,
  deleteDatabaseSync,
  backupDatabaseSync,
  defaultDatabaseDirectory,
  type SQLiteDatabase,
} from 'expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { Paths } from 'expo-file-system';
import { getDb, getSqlite, IMPORT_SAFETY_DB_NAME } from '../../db/client';
import { migrateWithForeignKeys, type ForeignKeyViolation } from '../../db/pragmas';
import { whileRestoring } from '../../db/restoreGate';
import migrationsBundle from '../../drizzle/migrations';
import { stripFileScheme, dirname, basename, decideImportAction, runSafeReplaceSequence } from './backupLogic';

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
}

// expo-sqlite paths are bare filesystem paths; expo-document-picker/expo-file-system URIs are
// "file://"-prefixed. Local seam between the two conventions, used only for paths that live
// under cache (allowed for expo-file-system) — never for the live db's `databases/` directory.
function toFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

/**
 * Copies the live database's contents into a fresh file under the cache directory, via SQLite's
 * own Backup API, entirely inside expo-sqlite's native module. expo-file-system's File.copy()
 * cannot read the live db: its permission model only auto-grants filesDir/cacheDir, and
 * expo-sqlite's `databases/` directory falls through to a raw OS check that fails on this device.
 * Exported (not just used by exportBackup()) so a test can drive the real backup step directly,
 * without going through the OS share sheet.
 */
export function createBackupFile(): { path: string; fileName: string } {
  const fileName = `fnix-backup-${todayIsoDate()}.db`;
  const cacheDir = stripFileScheme(Paths.cache.uri);

  const destDb = openDatabaseSync(fileName, { useNewConnection: true }, cacheDir);
  try {
    backupDatabaseSync({ sourceDatabase: getSqlite(), destDatabase: destDb });
  } finally {
    destDb.closeSync();
  }

  return { path: `${cacheDir}/${fileName}`, fileName };
}

export type ExportBackupResult = { success: true; fileName: string } | { success: false; error: string };

export async function exportBackup(): Promise<ExportBackupResult> {
  console.log('--- Fnix backup export ---');
  try {
    const { path, fileName } = createBackupFile();

    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      console.log('❌ [export] Sharing.isAvailableAsync() returned false on this device');
      return { success: false, error: 'Sharing is not available on this device' };
    }

    await Sharing.shareAsync(toFileUri(path), {
      mimeType: 'application/x-sqlite3',
      dialogTitle: 'Экспорт резервной копии Fnix',
    });

    console.log(`✅ [export] shared ${fileName}`);
    return { success: true, fileName };
  } catch (e) {
    console.log('❌ [export] failed:', e);
    return { success: false, error: String(e) };
  }
}

/**
 * Opens the picked file through a separate, temporary connection (never the app's live
 * db/client.ts connection) and counts its applied migrations. expo-sqlite has no read-only
 * open flag, so `PRAGMA query_only = ON` is what actually prevents writes through this probe.
 * Returns null if the file isn't a valid Fnix backup.
 */
function readMigrationCount(absolutePath: string): number | null {
  let probe: SQLiteDatabase | null = null;
  try {
    probe = openDatabaseSync(basename(absolutePath), { useNewConnection: true }, dirname(absolutePath));
    probe.execSync('PRAGMA query_only = ON;');
    const row = probe.getFirstSync<{ count: number }>('SELECT COUNT(*) as count FROM __drizzle_migrations;');
    return row?.count ?? 0;
  } catch (e) {
    console.log('[import] picked file has no readable __drizzle_migrations table:', e);
    return null;
  } finally {
    probe?.closeSync();
  }
}

function confirmDestructiveImport(fileName: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      'Импортировать резервную копию?',
      `Текущие данные будут заменены содержимым файла "${fileName}". Это действие нельзя отменить.`,
      [
        { text: 'Отмена', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Импортировать', style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}

/**
 * Backs up the live database into a sibling safety .db file first (SQLite Backup API), then
 * backs the given file's contents directly into the still-open live connection -- no file
 * swap, no close/reopen needed. On failure, restores from the safety backup before rethrowing.
 * If the process is killed mid-way instead of throwing, the leftover safety backup is picked
 * up by recoverFromInterruptedImport() in db/client.ts on the next launch.
 * Exported so a test can drive the real restore step directly, without the document picker.
 * Returns the restored data's broken foreign key references (see migrateWithForeignKeys).
 * Runs with background database work paused (see whileRestoring); the caller restarts it.
 */
export async function restoreFromBackupFile(pickedPath: string): Promise<ForeignKeyViolation[]> {
  return whileRestoring(() => runSafeReplaceSequence({
    backupCurrentToSafety: async () => {
      const safetyDb = openDatabaseSync(IMPORT_SAFETY_DB_NAME, { useNewConnection: true }, defaultDatabaseDirectory);
      backupDatabaseSync({ sourceDatabase: getSqlite(), destDatabase: safetyDb });
      safetyDb.closeSync();
    },
    replaceLiveWithPicked: async () => {
      const pickedDb = openDatabaseSync(basename(pickedPath), { useNewConnection: true }, dirname(pickedPath));
      pickedDb.execSync('PRAGMA query_only = ON;');
      try {
        backupDatabaseSync({ sourceDatabase: pickedDb, destDatabase: getSqlite() });
      } finally {
        pickedDb.closeSync();
      }
    },
    // backupDatabaseSync copies rows without checking keys, so the restored data is always checked.
    migrateLive: () => migrateWithForeignKeys(getDb(), () => migrate(getDb(), migrationsBundle), { force: true }),
    restoreFromSafety: async () => {
      console.warn('[import] replace failed — restoring original database from safety backup');
      const safetyDbRestore = openDatabaseSync(
        IMPORT_SAFETY_DB_NAME,
        { useNewConnection: true },
        defaultDatabaseDirectory
      );
      backupDatabaseSync({ sourceDatabase: safetyDbRestore, destDatabase: getSqlite() });
      safetyDbRestore.closeSync();
    },
    deleteSafety: async () => {
      deleteDatabaseSync(IMPORT_SAFETY_DB_NAME, defaultDatabaseDirectory);
    },
  }));
}

export type ImportBackupResult =
  | { success: true; violations: ForeignKeyViolation[] }
  | {
      success: false;
      reason: 'cancelled' | 'invalid-file' | 'newer-app-required' | 'confirmation-declined' | 'replace-failed';
      error?: string;
    };

export async function importBackup(): Promise<ImportBackupResult> {
  console.log('--- Fnix backup import ---');

  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/x-sqlite3', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
  });

  if (picked.canceled) {
    console.log('ℹ️ [import] cancelled at file picker');
    return { success: false, reason: 'cancelled' };
  }

  const asset = picked.assets[0];
  const pickedPath = stripFileScheme(asset.uri);

  const pickedCount = readMigrationCount(pickedPath);
  if (pickedCount === null) {
    console.log(`❌ [import] "${asset.name}" is not a valid Fnix backup`);
    return { success: false, reason: 'invalid-file' };
  }

  const bundledCount = migrationsBundle.journal.entries.length;
  console.log(`ℹ️ [import] picked file migrations: ${pickedCount}, app bundled migrations: ${bundledCount}`);

  if (decideImportAction(pickedCount, bundledCount) === 'reject-newer') {
    console.log('❌ [import] backup requires a newer version of the app — rejected before touching anything');
    return { success: false, reason: 'newer-app-required' };
  }

  const confirmed = await confirmDestructiveImport(asset.name);
  if (!confirmed) {
    console.log('ℹ️ [import] cancelled at confirmation dialog');
    return { success: false, reason: 'confirmation-declined' };
  }

  try {
    const violations = await restoreFromBackupFile(pickedPath);
    console.log(`✅ [import] backup restored successfully, foreign key violations: ${violations.length}`);
    return { success: true, violations };
  } catch (e) {
    console.log('❌ [import] failed, original database restored:', e);
    return { success: false, reason: 'replace-failed', error: String(e) };
  }
}

import {
  openDatabaseSync,
  defaultDatabaseDirectory,
  backupDatabaseSync,
  deleteDatabaseSync,
  type SQLiteDatabase,
} from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

export const DB_NAME = 'fnix.db';
export const IMPORT_SAFETY_DB_NAME = 'fnix.db.import-safety-backup';

/**
 * If the app process was killed mid-import, a safety backup created just before the replace
 * step may still be sitting next to the live db. Restore from it before anything else touches
 * the database. Must run before the first openLiveDatabase() call below.
 *
 * This uses expo-sqlite's own open/backup/delete natively, NOT expo-file-system: expo-file-system's
 * File API can't reliably read or write inside the app's SQLite `databases/` directory. Its
 * permission model auto-grants access only to filesDir/cacheDir; `databases/` falls through to a
 * raw OS canRead()/canWrite() check that fails on at least some Android versions ("Missing 'READ'
 * permission for accessing the file") even though the app owns the file. SQLite's own Backup API
 * has no such restriction since it never goes through expo-file-system at all.
 */
function recoverFromInterruptedImport(): void {
  let safetyDb: SQLiteDatabase | null = null;
  try {
    safetyDb = openDatabaseSync(IMPORT_SAFETY_DB_NAME, { useNewConnection: true }, defaultDatabaseDirectory);
    const row = safetyDb.getFirstSync<{ count: number }>(
      `SELECT COUNT(*) as count FROM sqlite_master WHERE type = 'table';`
    );
    const hasTables = (row?.count ?? 0) > 0;

    if (!hasTables) {
      // No interrupted import ever happened -- this is just the empty stub file that
      // openDatabaseSync creates on its own when nothing existed at this path before.
      safetyDb.closeSync();
      safetyDb = null;
      deleteDatabaseSync(IMPORT_SAFETY_DB_NAME, defaultDatabaseDirectory);
      return;
    }

    console.warn(
      '[db] Found a leftover import safety backup — a previous import did not finish. Restoring the pre-import database...'
    );
    const liveDb = openDatabaseSync(DB_NAME, { useNewConnection: true });
    backupDatabaseSync({ sourceDatabase: safetyDb, destDatabase: liveDb });
    liveDb.closeSync();
    safetyDb.closeSync();
    safetyDb = null;
    deleteDatabaseSync(IMPORT_SAFETY_DB_NAME, defaultDatabaseDirectory);
    console.warn('[db] Restore complete — continuing startup with the pre-import database.');
  } catch (e) {
    safetyDb?.closeSync();
    console.warn('[db] Failed while checking for an interrupted import:', e);
  }
}

recoverFromInterruptedImport();

function openLiveDatabase() {
  // Must run before any other statement, on every launch: expo-sqlite defaults to WAL,
  // which would leave a -wal sidecar file a raw file-copy backup could miss or that could
  // hold uncommitted data at copy time. DELETE mode keeps everything in the single .db file.
  const instance = openDatabaseSync(DB_NAME);
  instance.execSync('PRAGMA journal_mode = DELETE;');
  return instance;
}

const sqlite = openLiveDatabase();
const db = drizzle(sqlite, { schema });

export function getSqlite() {
  return sqlite;
}

export function getDb() {
  return db;
}

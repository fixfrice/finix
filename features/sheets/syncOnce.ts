import { isRestoring } from '../../db/restoreGate';
import { readSheetsSettings, recordSynced, recordSyncError } from '../../db/sheetsSettings';
import type { Db } from '../../db/types';
import { postToSheet, SheetsError } from './client';
import type { RunResult } from './scheduler';
import { hashText } from '../../lib/hash';
import { buildSheets } from './snapshot';

/**
 * Sends the current data if it differs from what the sheet already has. A restore replaces the
 * settings row too, so nothing is read or written while one is running; it asks for a sync itself.
 */
export async function syncOnce(db: Db, fetchFn: typeof fetch): Promise<RunResult> {
  if (isRestoring()) return 'done';
  const settings = readSheetsSettings(db);
  if (!settings?.url) return 'done';

  const sheets = buildSheets(db);
  const hash = hashText(JSON.stringify(sheets));
  if (hash === settings.syncedHash) {
    // The change that failed to sync has been undone.
    if (settings.lastError) recordSynced(db, settings.url, hash, settings.syncedAt);
    return 'done';
  }

  try {
    await postToSheet(fetchFn, settings, { action: 'sync', sheets });
  } catch (e) {
    if (!(e instanceof SheetsError)) throw e;
    if (!isRestoring()) recordSyncError(db, settings.url, e.code);
    return e.temporary ? 'retry' : 'done';
  }
  if (!isRestoring()) recordSynced(db, settings.url, hash, new Date().toISOString());
  return 'done';
}

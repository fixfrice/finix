import { addDatabaseChangeListener } from 'expo-sqlite';
import { create } from 'zustand';
import { getDb } from '../../db/client';
import { forgetSynced } from '../../db/sheetsSettings';
import { createSyncScheduler } from './scheduler';
import { SYNCED_TABLES } from './snapshot';
import { syncOnce } from './syncOnce';

export const useSheetsSyncStore = create<{ syncing: boolean }>(() => ({ syncing: false }));

const scheduler = createSyncScheduler(
  async () => {
    useSheetsSyncStore.setState({ syncing: true });
    try {
      return await syncOnce(getDb(), fetch);
    } catch (e) {
      console.warn('[sheets] sync failed', e);
      return 'done';
    } finally {
      useSheetsSyncStore.setState({ syncing: false });
    }
  },
  { debounceMs: 5_000, retryMs: [30_000, 60_000, 300_000] }
);

/** Syncs what changed while the app was closed, then after every change. Returns the unsubscribe. */
export function startSheetsSync(): () => void {
  const subscription = addDatabaseChangeListener(({ tableName }) => {
    if (SYNCED_TABLES.has(tableName)) scheduler.changed();
  });
  void scheduler.runNow();
  return () => {
    subscription.remove();
    scheduler.stop();
  };
}

/** Sends pending changes, if there are any, without waiting for the pause. */
export const syncPendingChanges = scheduler.runNow;

/** Rewrites the sheet even if nothing changed: the user asked, or a restore replaced the data. */
export function syncEverything(): Promise<void> {
  forgetSynced(getDb());
  return scheduler.runNow();
}

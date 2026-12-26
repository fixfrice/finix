import { eq, sql } from 'drizzle-orm';
import type { Db } from './types';
import { sheetsSettings } from './schema';

export type SheetsSettings = typeof sheetsSettings.$inferSelect;

export function readSheetsSettings(db: Db): SheetsSettings | undefined {
  return db.select().from(sheetsSettings).all()[0];
}

/** The settings row, created with a random key the first time the user opens the screen. */
export function ensureSheetsSettings(db: Db): SheetsSettings {
  const existing = readSheetsSettings(db);
  if (existing) return existing;
  db.insert(sheetsSettings).values({ secret: sql`lower(hex(randomblob(16)))` }).run();
  return readSheetsSettings(db)!;
}

/** A different link is a different sheet, so what was synced to the old one no longer counts. */
export function saveSheetsConnection(db: Db, { url, secret }: { url: string; secret: string }): void {
  const sameUrl = ensureSheetsSettings(db).url === url;
  db.update(sheetsSettings)
    .set({ url, secret, lastError: null, ...(sameUrl ? {} : { syncedAt: null, syncedHash: null }) })
    .run();
}

// Results are matched by url: the user may have switched sheets while the request was running.
export function recordSynced(db: Db, url: string, syncedHash: string, syncedAt: string | null): void {
  db.update(sheetsSettings).set({ syncedHash, syncedAt, lastError: null }).where(eq(sheetsSettings.url, url)).run();
}

export function recordSyncError(db: Db, url: string, lastError: string): void {
  db.update(sheetsSettings).set({ lastError }).where(eq(sheetsSettings.url, url)).run();
}

/** Makes the next sync send everything, even if the data matches the last hash. */
export function forgetSynced(db: Db): void {
  db.update(sheetsSettings).set({ syncedHash: null }).run();
}

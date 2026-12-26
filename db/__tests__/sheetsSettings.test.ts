import { sheetsSettings } from '../schema';
import {
  ensureSheetsSettings,
  forgetSynced,
  readSheetsSettings,
  recordSynced,
  recordSyncError,
  saveSheetsConnection,
} from '../sheetsSettings';
import type { Db } from '../types';
import { createTestDb } from './helpers/testDb';

const url = 'https://script.google.com/macros/s/abc/exec';
const at = '2026-12-27T10:00:00.000Z';

describe('sheets settings', () => {
  let db: Db;
  beforeEach(async () => {
    db = await createTestDb();
  });

  it('has no row until asked for, then keeps one row and one random key', () => {
    expect(readSheetsSettings(db)).toBeUndefined();
    const { secret } = ensureSheetsSettings(db);
    expect(secret).toMatch(/^[0-9a-f]{32}$/);
    expect(ensureSheetsSettings(db).secret).toBe(secret);
    expect(() => db.insert(sheetsSettings).values({ id: 2, secret: 'x' }).run()).toThrow();
  });

  it('forgets the last sync when the link changes, but not when only the key does', () => {
    saveSheetsConnection(db, { url, secret: 'a' });
    recordSynced(db, url, 'hash', at);

    saveSheetsConnection(db, { url, secret: 'b' });
    expect(readSheetsSettings(db)).toMatchObject({ secret: 'b', syncedHash: 'hash', syncedAt: at });

    saveSheetsConnection(db, { url: `${url}2`, secret: 'b' });
    expect(readSheetsSettings(db)).toMatchObject({ syncedHash: null, syncedAt: null });
  });

  it('ignores the result of a request to a link that has since been replaced', () => {
    saveSheetsConnection(db, { url, secret: 'a' });
    recordSynced(db, 'https://old', 'hash', at);
    recordSyncError(db, 'https://old', 'network');
    expect(readSheetsSettings(db)).toMatchObject({ syncedHash: null, lastError: null });
  });

  it('keeps the last sync time on an error and clears the error on success', () => {
    saveSheetsConnection(db, { url, secret: 'a' });
    recordSynced(db, url, 'hash', at);
    recordSyncError(db, url, 'network');
    expect(readSheetsSettings(db)).toMatchObject({ syncedAt: at, syncedHash: 'hash', lastError: 'network' });
    recordSynced(db, url, 'hash2', at);
    expect(readSheetsSettings(db)?.lastError).toBeNull();
    forgetSynced(db);
    expect(readSheetsSettings(db)).toMatchObject({ syncedAt: at, syncedHash: null });
  });
});

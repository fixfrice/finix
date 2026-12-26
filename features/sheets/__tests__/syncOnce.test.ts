import { createTestDb } from '../../../db/__tests__/helpers/testDb';
import { whileRestoring } from '../../../db/restoreGate';
import { accounts } from '../../../db/schema';
import { forgetSynced, readSheetsSettings, saveSheetsConnection } from '../../../db/sheetsSettings';
import type { Db } from '../../../db/types';
import { syncOnce } from '../syncOnce';

const url = 'https://script.google.com/macros/s/abc/exec';
const answering = (body: object) => jest.fn(async () => new Response(JSON.stringify(body)));
const addAccount = (db: Db) => db.insert(accounts).values({ name: 'Карта', type: 'card' }).run();

describe('syncOnce', () => {
  let db: Db;
  beforeEach(async () => {
    db = await createTestDb();
  });

  it('does nothing until a link is set', async () => {
    const fetchFn = answering({ ok: true });
    expect(await syncOnce(db, fetchFn)).toBe('done');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('sends only when the data differs from the last sync, or that was forgotten', async () => {
    const fetchFn = answering({ ok: true });
    saveSheetsConnection(db, { url, secret: 'k' });
    await syncOnce(db, fetchFn);
    await syncOnce(db, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(readSheetsSettings(db)?.syncedAt).toBeTruthy();

    addAccount(db);
    await syncOnce(db, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(2);

    forgetSynced(db);
    await syncOnce(db, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('keeps a failed change pending and retries only temporary errors', async () => {
    saveSheetsConnection(db, { url, secret: 'k' });
    expect(await syncOnce(db, answering({ ok: false, error: 'busy' }))).toBe('retry');
    expect(readSheetsSettings(db)).toMatchObject({ lastError: 'busy', syncedHash: null });
    expect(await syncOnce(db, answering({ ok: false, error: 'bad-key' }))).toBe('done');
    expect(readSheetsSettings(db)).toMatchObject({ lastError: 'bad-key', syncedHash: null });
    await syncOnce(db, answering({ ok: true }));
    expect(readSheetsSettings(db)?.lastError).toBeNull();
  });

  it('leaves a change made during the request for the next run', async () => {
    saveSheetsConnection(db, { url, secret: 'k' });
    await syncOnce(db, async () => {
      addAccount(db);
      return new Response('{"ok":true}');
    });
    const fetchFn = answering({ ok: true });
    await syncOnce(db, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('stays away from the database while a restore runs', async () => {
    saveSheetsConnection(db, { url, secret: 'k' });
    const fetchFn = answering({ ok: true });
    await whileRestoring(async () => {
      await syncOnce(db, fetchFn);
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

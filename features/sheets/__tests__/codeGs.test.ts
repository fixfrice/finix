import { readFileSync } from 'fs';
import path from 'path';
import vm from 'vm';

const source = readFileSync(path.join(__dirname, '../../../google-sheets/Code.gs'), 'utf8');
const KEY = '0123456789abcdef';

/** The few SpreadsheetApp calls Code.gs makes, over a plain grid with the same bounds checks. */
class FakeSheet {
  grid: unknown[][];
  formats: unknown[][];
  constructor(grid: unknown[][] = [], private maxRows = 1000, private maxColumns = 26) {
    this.grid = grid;
    this.formats = [];
  }
  getLastRow() {
    return this.grid.reduce((last, row, i) => (row.some((c) => c !== '' && c !== undefined) ? i + 1 : last), 0);
  }
  getMaxRows = () => this.maxRows;
  getMaxColumns = () => this.maxColumns;
  insertRowsAfter(_after: number, count: number) {
    this.maxRows += count;
  }
  insertColumnsAfter(_after: number, count: number) {
    this.maxColumns += count;
  }
  setFrozenRows() {}
  getRange(row: number, column: number, height: number, width: number) {
    if (row + height - 1 > this.maxRows || column + width - 1 > this.maxColumns) throw new Error('Out of bounds');
    const write = (target: unknown[][], values: unknown[][]) => {
      if (values.length !== height || values.some((r) => r.length !== width)) throw new Error('Wrong size');
      values.forEach((r, i) => {
        const line = (target[row - 1 + i] ??= []);
        r.forEach((value, j) => (line[column - 1 + j] = value));
      });
    };
    const range = {
      setValues: (values: unknown[][]) => (write(this.grid, values), range),
      setNumberFormats: (values: unknown[][]) => (write(this.formats, values), range),
      setFontWeight: () => range,
      clearContent: () => (write(this.grid, Array.from({ length: height }, () => Array(width).fill(''))), range),
    };
    return range;
  }
}

function load({ key = KEY, sheets = {}, locked = false }: { key?: string | null; sheets?: Record<string, FakeSheet>; locked?: boolean } = {}) {
  const releaseLock = jest.fn();
  const context = vm.createContext({
    console: { error: () => {} },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text: string) => ({ text, setMimeType: () => ({ text }) }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => !locked, releaseLock }) },
    SpreadsheetApp: {
      flush: () => {},
      getActiveSpreadsheet: () => ({
        getSheetByName: (name: string) => sheets[name] ?? null,
        insertSheet: (name: string) => (sheets[name] = new FakeSheet()),
      }),
    },
  });
  vm.runInContext(key === null ? source : source.replace('ВСТАВЬТЕ_КЛЮЧ', key), context);
  const postText = (contents: string) => JSON.parse(context.doPost({ postData: { contents } }).text);
  return { sheets, releaseLock, postText, post: (body: object) => postText(JSON.stringify({ v: 1, key: KEY, ...body })) };
}

const sheet = (rows: unknown[][], name = 'Счета') => ({ name, header: ['ID', 'Имя'], formats: ['0', 'text'], rows });

describe('Code.gs', () => {
  it('answers a ping without touching the spreadsheet', () => {
    const app = load();
    expect(app.post({ action: 'ping' })).toEqual({ ok: true });
    expect(app.sheets).toEqual({});
  });

  it.each([
    ['a wrong key', { key: 'nope' }, 'bad-key'],
    ['another protocol version', { v: 2 }, 'version'],
    ['an unknown action', { action: 'drop' }, 'bad-request'],
    ['a row of the wrong width', { sheets: [sheet([[1, 'a']]), sheet([[1]], 'Бюджеты')] }, 'bad-request'],
    ['a cell that is not text or a number', { sheets: [sheet([[1, { a: 1 }]])] }, 'bad-request'],
  ])('refuses %s and writes nothing', (_name, change, error) => {
    const app = load();
    expect(app.post({ action: 'sync', sheets: [sheet([[1, 'a']])], ...change })).toEqual({ ok: false, error });
    expect(app.sheets).toEqual({});
  });

  it('refuses broken JSON, and everything while the placeholder key is in place', () => {
    expect(load().postText('{')).toEqual({ ok: false, error: 'bad-request' });
    expect(load({ key: null }).post({ key: 'ВСТАВЬТЕ_КЛЮЧ', action: 'ping' })).toEqual({ ok: false, error: 'key-not-set' });
  });

  it('replaces old rows, clears the ones left over and keeps other sheets', () => {
    const mine = new FakeSheet([['x', 'y']]);
    const old = new FakeSheet([['ID', 'Имя'], [1, 'a'], [2, 'b'], [3, 'c']]);
    const app = load({ sheets: { Счета: old, Мой: mine } });
    expect(app.post({ action: 'sync', sheets: [sheet([[9, 'z']])] })).toEqual({ ok: true });
    expect(old.grid).toEqual([['ID', 'Имя'], [9, "'z"], ['', ''], ['', '']]);
    expect(mine.grid).toEqual([['x', 'y']]);
    expect(app.releaseLock).toHaveBeenCalled();
  });

  it('leaves only the header when there are no rows', () => {
    const app = load({ sheets: { Счета: new FakeSheet([['ID', 'Имя'], [1, 'a']]) } });
    app.post({ action: 'sync', sheets: [sheet([])] });
    expect(app.sheets['Счета'].getLastRow()).toBe(1);
  });

  it('grows a sheet that is too small', () => {
    const app = load({ sheets: { Счета: new FakeSheet([], 2, 1) } });
    expect(app.post({ action: 'sync', sheets: [sheet([[1, 'a'], [2, 'b'], [3, 'c']])] })).toEqual({ ok: true });
    expect(app.sheets['Счета'].getLastRow()).toBe(4);
  });

  it('keeps text as text and numbers as numbers', () => {
    const app = load();
    app.post({ action: 'sync', sheets: [sheet([[1, '=1+1'], [2, ''], [3, '1/2']])] });
    expect(app.sheets['Счета'].grid.slice(1)).toEqual([[1, "'=1+1"], [2, ''], [3, "'1/2"]]);
    expect(app.sheets['Счета'].formats[1]).toEqual(['0', 'General']);
  });

  it('says busy when another request holds the lock', () => {
    expect(load({ locked: true }).post({ action: 'sync', sheets: [] })).toEqual({ ok: false, error: 'busy' });
  });
});

/**
 * Fnix → Google Таблицы. Принимает данные из приложения и перезаписывает листы.
 * Инструкция: README.md, раздел «Google Таблицы».
 *
 * @OnlyCurrentDoc
 */

// Тот же ключ, что в Fnix: Настройки → Google Sheets. Не короче 16 символов.
const KEY = 'ВСТАВЬТЕ_КЛЮЧ';
const VERSION = 1;

function doGet() {
  return ContentService.createTextOutput('Скрипт Fnix работает. Вставьте эту ссылку в приложение.');
}

function doPost(e) {
  try {
    return reply(handle(e.postData.contents));
  } catch (error) {
    console.error(error);
    return reply({ ok: false, error: 'internal' });
  }
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function handle(text) {
  let request;
  try {
    request = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: 'bad-request' };
  }
  if (KEY.length < 16) return { ok: false, error: 'key-not-set' };
  if (!request || request.key !== KEY) return { ok: false, error: 'bad-key' };
  if (request.v !== VERSION) return { ok: false, error: 'version' };
  if (request.action === 'ping') return { ok: true };
  if (request.action !== 'sync' || !Array.isArray(request.sheets) || !request.sheets.every(isValidSheet)) {
    return { ok: false, error: 'bad-request' };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    request.sheets.forEach((sheet) => writeSheet(spreadsheet, sheet));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

function isValidSheet(sheet) {
  if (!sheet || typeof sheet.name !== 'string' || !sheet.name) return false;
  if (![sheet.header, sheet.formats, sheet.rows].every(Array.isArray)) return false;
  const width = sheet.header.length;
  return (
    width > 0 &&
    sheet.formats.length === width &&
    sheet.rows.every(
      (row) =>
        Array.isArray(row) &&
        row.length === width &&
        row.every((cell) => typeof cell === 'string' || typeof cell === 'number')
    )
  );
}

// Сначала новые строки, потом очистка лишних старых: при сбое лист не останется пустым.
function writeSheet(spreadsheet, { name, header, formats, rows }) {
  const sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
  const width = header.length;
  const height = rows.length + 1;
  const oldHeight = sheet.getLastRow();

  if (sheet.getMaxRows() < height) sheet.insertRowsAfter(sheet.getMaxRows(), height - sheet.getMaxRows());
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());

  sheet.getRange(1, 1, 1, width).setValues([header]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (rows.length) {
    const numberFormats = formats.map((format) => (format === 'text' ? 'General' : format));
    sheet
      .getRange(2, 1, rows.length, width)
      .setNumberFormats(rows.map(() => numberFormats))
      .setValues(rows.map((row) => row.map((cell, i) => (formats[i] === 'text' ? asText(cell) : cell))));
  }
  if (oldHeight > height) sheet.getRange(height + 1, 1, oldHeight - height, width).clearContent();
}

// Апостроф оставляет значение текстом: заметка «=1+1» не станет формулой, а «1/2» — датой.
function asText(cell) {
  return cell === '' ? '' : `'${cell}`;
}

// Pure and self-contained: scripts/check-statement.mjs runs it in plain Node.
import type { PdfPage, PdfText } from '../pdf/types';

/** Operation name → its line in the statement's summary. */
const SUMMARY_LABELS = {
  Покупка: 'Покупки',
  Пополнение: 'Пополнения',
  Перевод: 'Переводы',
  'Перевод на свой счет': 'Переводы на свои счета',
  'Поступление со своего счета': 'Поступления со своих счетов',
  Снятие: 'Снятия',
  Разное: 'Разное',
  'Зачисление кредита': 'Зачисления кредитов',
} as const;

export type Operation = keyof typeof SUMMARY_LABELS;
const isOperation = (name: string): name is Operation => Object.hasOwn(SUMMARY_LABELS, name);

export type StatementRow = {
  date: string; // 'YYYY-MM-DD'
  /** Signed, in tiyn: a purchase is negative, its refund positive. */
  amount: number;
  operation: Operation;
  /** The merchant, the person or the own account. */
  details: string;
  /** Not yet settled by the bank; it may still change. */
  isBlocked: boolean;
  /** The bank's later correction of a purchase in a foreign currency. */
  isFxDifference: boolean;
  /** The amount in the purchase's own currency, as printed: «- 7,99 USD». */
  original: string | null;
};

export type Statement = {
  period: { start: string; end: string };
  cardLast4: string | null;
  openingBalance: number;
  closingBalance: number;
  /** Summary lines of the statement by label, signed, in tiyn. */
  totals: Record<string, number>;
  rows: StatementRow[];
  /** Dates of table rows that could not be read; they are missing from `rows`. */
  unreadable: string[];
};

/** The PDF is not a Kaspi Gold statement in Russian. */
export class NotAStatementError extends Error {
  constructor() {
    super('Not a Kaspi Gold statement');
    this.name = 'NotAStatementError';
  }
}

const DATE = /^\d{2}\.\d{2}\.\d{2}$/;
const AMOUNT = /^([+-])\s*(\d[\d\s]*),(\d{2})\s*₸$/;
const ORIGINAL = /^\(\s*([+-]?\s*\d[\d\s]*,\d{2}\s+[A-Z]{3})\s*\)$/;
const PERIOD = /Kaspi Gold за период с (\d{2}\.\d{2}\.\d{2}) по (\d{2}\.\d{2}\.\d{2})/;
const FX_DIFFERENCE = 'Курсовая разница';
/** The «blocked» mark is a 10 pt picture; the logo and the QR code are several times bigger. */
const MARK_MAX_SIZE = 20;
const SAME_LINE = 3;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();
const toIsoDate = (text: string) => `20${text.slice(6, 8)}-${text.slice(3, 5)}-${text.slice(0, 2)}`;

function parseAmount(text: string): number | null {
  const match = AMOUNT.exec(text);
  if (!match) return null;
  const minor = Number(match[2].replace(/\s/g, '')) * 100 + Number(match[3]);
  return match[1] === '-' && minor ? -minor : minor;
}

type Columns = { amount: number; details: number };
type Cells = { date: string; amount: string[]; operation: string[]; details: string[]; isBlocked: boolean };

/**
 * The PDF draws the table cell by cell: date, amount, operation, details, then what wrapped onto
 * the next line. So a date opens a row and everything up to the next date belongs to it, wherever
 * the page breaks; x tells the column.
 */
function tableRows(pages: PdfPage[]): Cells[] {
  let columns: Columns | null = null;
  let row: Cells | null = null;
  const rows: Cells[] = [];
  for (const page of pages) {
    const marks = page.images.filter((i) => i.width < MARK_MAX_SIZE && i.height < MARK_MAX_SIZE);
    for (const { str, x, y } of page.items) {
      const text = clean(str);
      if (!columns) {
        columns = tableColumns(page.items, text, y);
        continue;
      }
      if (x < columns.amount && DATE.test(text)) {
        const isBlocked = marks.some((m) => m.x > columns!.amount && Math.abs(m.y - y) < SAME_LINE);
        row = { date: toIsoDate(text), amount: [], operation: [], details: [], isBlocked };
        rows.push(row);
      } else if (row && x >= columns.details) {
        row.details.push(text);
      } else if (row && (AMOUNT.test(text) || ORIGINAL.test(text))) {
        row.amount.push(text);
      } else if (row && x > columns.amount) {
        row.operation.push(text);
      }
      // What is left of the amounts and is no date is the page's header, footer or footnote.
    }
  }
  if (!columns) throw new NotAStatementError();
  return rows;
}

/** Columns from the header line, once `text` is its last title. */
function tableColumns(items: PdfText[], text: string, y: number): Columns | null {
  if (text !== 'Детали') return null;
  const title = (name: string) => items.find((i) => clean(i.str) === name && Math.abs(i.y - y) < SAME_LINE);
  const date = title('Дата');
  const amount = title('Сумма');
  const details = title('Детали');
  if (!date || !amount || !title('Операция') || !details) return null;
  // Long amounts start left of their title; details are aligned to it.
  return { amount: (date.x + amount.x) / 2, details: details.x - SAME_LINE };
}

function toStatementRow(cells: Cells): StatementRow | null {
  const amounts = cells.amount.filter((a) => AMOUNT.test(a));
  const amount = amounts.length === 1 ? parseAmount(amounts[0]) : null;
  const operation = cells.operation.join(' ');
  if (amount == null || !isOperation(operation)) return null;
  const original = cells.amount.map((a) => ORIGINAL.exec(a)?.[1]).find((a) => a != null);
  return {
    date: cells.date,
    amount,
    operation,
    details: cells.details.filter((d) => d !== FX_DIFFERENCE).join(' '),
    isBlocked: cells.isBlocked,
    isFxDifference: cells.details.includes(FX_DIFFERENCE),
    original: original ? clean(original) : null,
  };
}

/** The summary is two blocks side by side; the left one holds the card's totals. */
function readSummary(items: PdfText[]) {
  const lines = items.flatMap((label) => {
    if (AMOUNT.test(clean(label.str))) return [];
    const next = items
      .filter((i) => i.x > label.x && Math.abs(i.y - label.y) < SAME_LINE)
      .sort((a, b) => a.x - b.x)[0];
    const amount = next && parseAmount(clean(next.str));
    return amount == null ? [] : [{ label: clean(label.str), amount }];
  });
  // «Доступно на 01.03.26:» with a colon is the balance in the page's title.
  const [opening, closing] = lines.filter((l) => /^Доступно на \d{2}\.\d{2}\.\d{2}$/.test(l.label));
  if (!opening || !closing) throw new NotAStatementError();
  const known = new Set<string>(Object.values(SUMMARY_LABELS));
  const totals = Object.fromEntries(lines.filter((l) => known.has(l.label)).map((l) => [l.label, l.amount]));
  return { openingBalance: opening.amount, closingBalance: closing.amount, totals };
}

/** The first page is a certificate; the statement starts on the page titled «ВЫПИСКА». */
export function parseKaspiStatement(allPages: PdfPage[]): Statement {
  const start = allPages.findIndex((p) => p.items.some((i) => clean(i.str) === 'ВЫПИСКА'));
  if (start === -1) throw new NotAStatementError();
  const pages = allPages.slice(start);
  const title = pages[0].items.map((i) => PERIOD.exec(clean(i.str))).find((m) => m != null);
  if (!title) throw new NotAStatementError();

  const cells = tableRows(pages);
  const rows = cells.map(toStatementRow);
  return {
    period: { start: toIsoDate(title[1]), end: toIsoDate(title[2]) },
    cardLast4: pages[0].items.map((i) => /^\*(\d{4})$/.exec(clean(i.str))?.[1]).find((c) => c != null) ?? null,
    ...readSummary(pages[0].items),
    rows: rows.filter((r) => r != null),
    unreadable: cells.filter((_, i) => rows[i] == null).map((c) => c.date),
  };
}

/** `label` is a summary line, or null for the balance; `difference` = statement − rows, in tiyn. */
export type Mismatch = { label: string | null; difference: number };

/** Where the rows disagree with the statement's own figures; empty when nothing was lost. */
export function reconcile({ rows, totals, openingBalance, closingBalance }: Statement): Mismatch[] {
  const sum = (list: StatementRow[]) => list.reduce((total, r) => total + r.amount, 0);
  const byType = Object.entries(SUMMARY_LABELS).map(([operation, label]) => ({
    label,
    difference: (totals[label] ?? 0) - sum(rows.filter((r) => r.operation === operation)),
  }));
  return [{ label: null, difference: closingBalance - openingBalance - sum(rows) }, ...byType].filter(
    (m) => m.difference !== 0
  );
}

import type { PdfPage } from '../../pdf/types';

/**
 * A made-up Kaspi Gold statement laid out like a real one (same columns, order and marks). Every
 * person, merchant, number and amount is invented.
 */
type Line = {
  date: string; // 'дд.мм.гг'
  amount: string;
  operation: string;
  details: string;
  original?: string;
  fx?: boolean;
  blocked?: boolean;
};

export const LINES: Line[] = [
  { date: '20.03.26', amount: '- 1 200,00 ₸', operation: 'Покупка', details: 'Тестовая Кофейня', blocked: true },
  { date: '19.03.26', amount: '- 3 990,50 ₸', operation: 'Покупка', details: 'PINDUODUO.com', original: '(- 7,99 USD)' },
  { date: '19.03.26', amount: '+ 12,30 ₸', operation: 'Покупка', details: 'PinDuoDuo', fx: true },
  { date: '18.03.26', amount: '- 250,00 ₸', operation: 'Покупка', details: 'Автобус Тест' },
  { date: '18.03.26', amount: '- 250,00 ₸', operation: 'Покупка', details: 'Автобус Тест' },
  { date: '17.03.26', amount: '+ 40 000,00 ₸', operation: 'Поступление со|своего счета', details: 'С Kaspi Депозита' },
  { date: '16.03.26', amount: '- 100 000,00 ₸', operation: 'Перевод на свой|счет', details: 'На Kaspi Депозит' },
  { date: '15.03.26', amount: '+ 300 000,00 ₸', operation: 'Поступление со|своего счета', details: 'Со Счета самозанятого' },
  { date: '14.03.26', amount: '- 20 000,00 ₸', operation: 'Покупка', details: 'Отбасы банк. Пополнение депозита' },
  { date: '13.03.26', amount: '+ 5 000,00 ₸', operation: 'Пополнение', details: 'Вымысел В.' },
  { date: '12.03.26', amount: '- 7 000,00 ₸', operation: 'Перевод', details: 'Вымысел В.' },
  { date: '11.03.26', amount: '+ 1 500,00 ₸', operation: 'Покупка', details: 'Магазин «Пример»' },
  { date: '10.03.26', amount: '- 4 500,00 ₸', operation: 'Покупка', details: 'Магазин «Пример»' },
  { date: '05.03.26', amount: '- 150 000,00 ₸', operation: 'Покупка', details: 'Аренда Тест' },
  { date: '02.03.26', amount: '- 10 000,00 ₸', operation: 'Снятие', details: 'Банкомат Тест' },
];

const TOTALS: [string, string][] = [
  ['Пополнения', '+ 5 000,00 ₸'],
  ['Поступления со своих счетов', '+ 340 000,00 ₸'],
  ['Зачисления кредитов', '+ 0,00 ₸'],
  ['Переводы', '- 7 000,00 ₸'],
  ['Переводы на свои счета', '- 100 000,00 ₸'],
  ['Покупки', '- 178 678,20 ₸'],
  ['Снятия', '- 10 000,00 ₸'],
  ['Разное', '+ 0,00 ₸'],
];
export const OPENING = 100_000_00;
export const CLOSING = 149_321_80;

const LINE_HEIGHT = 15.9;

function newPage(page: number): PdfPage {
  return {
    page,
    items: [
      { str: 'АО «Kaspi Bank», БИК TESTTEST, www.kaspi.kz', x: 40, y: 27.5 },
      { str: 'Приложение к справке №0000000000 от 21 марта 2026', x: 40, y: 814.6 },
    ],
    images: [],
  };
}

/** `perPage` puts a page break after that many rows; `cutRow` moves a row's second line past it. */
export function statementPages(lines: Line[] = LINES, { perPage = 8, cutRow = false } = {}): PdfPage[] {
  const certificate = newPage(1);
  certificate.items.push({ str: 'Выписка по Kaspi Gold за период с 01.03.26 по 20.03.26 прилагается.', x: 40, y: 500 });
  certificate.images.push({ x: 40, y: 756.6, width: 46.8, height: 46.8 });

  const first = newPage(2);
  first.images.push({ x: 40, y: 756.6, width: 46.8, height: 46.8 });
  const put = (page: PdfPage, y: number, ...cells: [number, string][]) =>
    cells.forEach(([x, str]) => page.items.push({ str, x, y }));
  put(first, 674, [40, 'ВЫПИСКА']);
  put(first, 654, [40, 'по Kaspi Gold за период с 01.03.26 по 20.03.26']);
  put(first, 621, [326.6, 'Номер карты:'], [403.1, '*0000']);
  put(first, 592.5, [40, 'Доступно на 20.03.26:'], [218, '+ 149 321,80 ₸'], [326.5, 'Валюта счета:'], [403, 'тенге']);
  put(first, 516.4, [43.2, 'Доступно на 01.03.26'], [244.3, '+ 100 000,00 ₸'], [330.9, 'Остаток'], [536, '0,00 ₸']);
  TOTALS.forEach(([label, amount], i) => put(first, 500.5 - i * LINE_HEIGHT, [48.8, label], [233.2, amount]));
  put(first, 373.2, [43.2, 'Доступно на 20.03.26'], [238.8, '+ 149 321,80 ₸']);
  put(first, 333.7, [59, 'Дата'], [133.6, 'Сумма'], [243, 'Операция'], [311.5, 'Детали']);

  const pages = [certificate, first];
  let y = 317.8;
  lines.forEach((line, i) => {
    let page = pages[pages.length - 1];
    if (i > 0 && i % perPage === 0) {
      page = newPage(pages.length + 1);
      pages.push(page);
      y = 787.7;
    }
    const [operation, wrapped] = line.operation.split('|');
    put(page, y, [51.8, line.date], [140, line.amount], [238, operation], [311, line.details]);
    if (line.blocked) page.images.push({ x: 297.9, y, width: 10, height: 10 });
    const second: [number, string][] = [];
    if (line.original) second.push([135, line.original]);
    if (wrapped) second.push([236, wrapped]);
    if (line.fx) second.push([311, 'Курсовая разница']);
    if (second.length) {
      if (cutRow && (i + 1) % perPage === 0) {
        page = newPage(pages.length + 1);
        // The next row starts a page of its own; its number stays right because rows are counted, not placed.
        pages.push(page);
        y = 787.7;
      } else {
        y -= LINE_HEIGHT;
      }
      put(page, y, ...second);
    }
    y -= LINE_HEIGHT;
  });

  const last = pages[pages.length - 1];
  put(last, 163.1, [48.9, '- Сумма заблокирована. Банк ожидает подтверждения от платежной системы.']);
  last.images.push({ x: 40, y: 163.1, width: 10, height: 10 });
  put(last, 146.6, [40, 'Раздел «Краткое содержание операций по карте», в строках «Переводы на свои']);
  return pages;
}

import { NotAStatementError, parseKaspiStatement, reconcile } from '../kaspi/parseStatement';
import { CLOSING, LINES, OPENING, statementPages } from './helpers/statement';

const parse = (...args: Parameters<typeof statementPages>) => parseKaspiStatement(statementPages(...args));

describe('parseKaspiStatement', () => {
  it('skips the certificate and reads the header', () => {
    expect(parse()).toMatchObject({
      period: { start: '2026-03-01', end: '2026-03-20' },
      cardLast4: '0000',
      openingBalance: OPENING,
      closingBalance: CLOSING,
      unreadable: [],
    });
  });

  it('reads every row across pages and agrees with the balance and every total', () => {
    const statement = parse();
    expect(statement.rows).toHaveLength(LINES.length);
    expect(reconcile(statement)).toEqual([]);
  });

  it('joins an operation that wraps, also over a page break', () => {
    expect(parse().rows[5]).toMatchObject({ operation: 'Поступление со своего счета', details: 'С Kaspi Депозита', amount: 40_000_00 });
    expect(parse().rows[6]).toMatchObject({ operation: 'Перевод на свой счет', amount: -100_000_00 });
    const cut = parse(LINES, { perPage: 6, cutRow: true });
    expect(cut.rows).toEqual(parse().rows);
  });

  it('keeps the foreign amount inside its row', () => {
    expect(parse().rows[1]).toEqual({
      date: '2026-03-19',
      amount: -3_990_50,
      operation: 'Покупка',
      details: 'PINDUODUO.com',
      isBlocked: false,
      isFxDifference: false,
      original: '- 7,99 USD',
    });
  });

  it('marks the exchange difference and leaves the merchant in the details', () => {
    expect(parse().rows[2]).toMatchObject({ details: 'PinDuoDuo', isFxDifference: true, amount: 12_30 });
    expect(parse().rows.filter((r) => r.isFxDifference)).toHaveLength(1);
  });

  it('marks blocked rows by the picture next to them, not the one in the footnote', () => {
    expect(parse().rows.filter((r) => r.isBlocked)).toEqual([expect.objectContaining({ details: 'Тестовая Кофейня' })]);
  });

  it('keeps a refund positive', () => {
    expect(parse().rows[11]).toMatchObject({ operation: 'Покупка', amount: 1_500_00 });
  });

  it('reports a row it cannot read instead of dropping it silently', () => {
    const statement = parse(LINES.map((l, i) => (i === 3 ? { ...l, operation: 'Нечто новое' } : l)));
    expect(statement.unreadable).toEqual(['2026-03-18']);
    expect(statement.rows).toHaveLength(LINES.length - 1);
  });

  it('refuses another PDF', () => {
    expect(() => parseKaspiStatement([])).toThrow(NotAStatementError);
    expect(() => parseKaspiStatement(statementPages().slice(0, 1))).toThrow(NotAStatementError);
  });
});

describe('reconcile', () => {
  it('names the balance and the type when a row is lost', () => {
    const statement = parse(LINES.filter((l) => l.operation !== 'Перевод'));
    expect(reconcile(statement)).toEqual([
      { label: null, difference: -7_000_00 },
      { label: 'Переводы', difference: -7_000_00 },
    ]);
  });

  it('catches a type read wrongly although the balance agrees', () => {
    const statement = parse(LINES.map((l) => (l.operation === 'Снятие' ? { ...l, operation: 'Разное' } : l)));
    expect(reconcile(statement).map((m) => m.label)).toEqual(['Снятия', 'Разное']);
  });
});

import { groupByDate, operationKind, operationView, statementCsv, statementTotals, type StatementContext, type StatementRow } from '../statement';

const CARD = 1;
const DEPOSIT = 2;
const row = (over: Partial<StatementRow>): StatementRow => ({
  date: '2026-12-01',
  amount: 100_00,
  type: 'expense',
  accountId: CARD,
  toAccountId: null,
  source: 'manual',
  categoryId: 7,
  note: null,
  ...over,
});
const toDeposit = row({ type: 'transfer', toAccountId: DEPOSIT, categoryId: null });
const card: StatementContext = {
  account: { id: CARD, type: 'card' },
  accountNames: new Map([[CARD, 'Карта'], [DEPOSIT, 'Вклад']]),
  categories: new Map([[7, { name: 'Продукты', icon: 'cart', color: '#123456' }]]),
};
const deposit: StatementContext = { ...card, account: { id: DEPOSIT, type: 'deposit' } };

describe('operationKind', () => {
  it('names a transfer by the side the account is on', () => {
    expect(operationKind(toDeposit, card.account)).toBe('transfer');
    expect(operationKind(toDeposit, deposit.account)).toBe('topUp');
    expect(operationKind({ ...toDeposit, accountId: DEPOSIT, toAccountId: CARD }, deposit.account)).toBe('withdraw');
  });

  it('tells interest and refunds from plain income and expenses', () => {
    expect(operationKind(row({ type: 'income', source: 'interest' }), card.account)).toBe('interest');
    expect(operationKind(row({ amount: -500 }), card.account)).toBe('refund');
    expect(operationKind(row({ type: 'income' }), card.account)).toBe('income');
    expect(operationKind(row({}), card.account)).toBe('expense');
  });
});

it('operationView titles a transfer by the other account and the rest by category', () => {
  expect(operationView(toDeposit, card)).toMatchObject({ title: 'Вклад', icon: 'swap-horizontal' });
  expect(operationView(toDeposit, deposit)).toMatchObject({ title: 'Карта' });
  expect(operationView(row({}), card)).toEqual({ kind: 'expense', title: 'Продукты', icon: 'cart', color: '#123456' });
});

it('statementTotals counts transfers and refunds by where the money went', () => {
  const rows = [row({ amount: 300 }), row({ amount: -50 }), row({ type: 'income', amount: 1_000 }), { ...toDeposit, amount: 200 }];
  expect(statementTotals(rows, CARD)).toEqual({ incoming: 1_050, outgoing: 500 });
  expect(statementTotals([{ ...toDeposit, amount: 200 }], DEPOSIT)).toEqual({ incoming: 200, outgoing: 0 });
  expect(statementTotals([], CARD)).toEqual({ incoming: 0, outgoing: 0 });
});

it('groupByDate keeps the order of days and rows', () => {
  const rows = [
    { id: 3, date: '2026-12-02' },
    { id: 2, date: '2026-12-01' },
    { id: 1, date: '2026-12-01' },
  ];
  expect(groupByDate(rows)).toEqual([
    { date: '2026-12-02', data: [rows[0]] },
    { date: '2026-12-01', data: [rows[1], rows[2]] },
  ]);
});

it('statementCsv escapes quotes and formulas and signs the amounts', () => {
  const rows = [row({ amount: 1_234_56, note: 'ТОО "Ромашка"; чек' }), row({ type: 'income', amount: 5, note: '=1+1' })];
  expect(statementCsv(rows, card, ['Дата', 'Сумма'], (kind) => kind)).toBe(
    '\uFEFF"Дата";"Сумма"\r\n' +
      '2026-12-01;"Продукты";"expense";"ТОО ""Ромашка""; чек";-1234,56\r\n' +
      `2026-12-01;"Продукты";"income";"'=1+1";0,05\r\n`
  );
});

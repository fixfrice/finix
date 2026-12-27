import {
  canAdvance,
  initWizard,
  splitByUsage,
  toTransactionInput,
  wizardReducer,
  wizardSteps,
  type WizardAction,
  type WizardPreset,
  type WizardState,
} from '../wizard';

const CARD = 1;
const CASH = 2;
const DEPOSIT = 3;
const FOOD = 10;
const SALARY = 20;
const TODAY = '2026-03-15';

const accounts = [
  { id: CARD, type: 'card' as const },
  { id: CASH, type: 'cash' as const },
  { id: DEPOSIT, type: 'deposit' as const },
];
const lastUsed = { expense: CARD, income: CASH, transfer: { accountId: CARD, toAccountId: DEPOSIT } };
const noHistory = { expense: null, income: null, transfer: null };

const start = (preset?: WizardPreset, last: Parameters<typeof initWizard>[0]['lastUsed'] = lastUsed) =>
  initWizard({ preset, lastUsed: last, accounts, today: TODAY });
const run = (state: WizardState, ...actions: WizardAction[]) => actions.reduce(wizardReducer, state);

const amount = (text: string): WizardAction => ({ type: 'setAmount', text });
const pick = (value: 'income' | 'expense' | 'transfer'): WizardAction => ({ type: 'pickType', value });
const category = (id: number): WizardAction => ({ type: 'pickCategory', id });
const next: WizardAction = { type: 'next' };
const back: WizardAction = { type: 'back' };

describe('steps', () => {
  it('records an expense on the last account in two taps after the amount', () => {
    const state = run(start(), amount('2500,5'), pick('expense'), category(FOOD));
    expect(toTransactionInput(state)).toEqual({
      date: TODAY,
      amount: 250_050,
      type: 'expense',
      accountId: CARD,
      toAccountId: null,
      categoryId: FOOD,
      isUnplanned: false,
      isCash: false,
    });
  });

  it('uses the last account of the chosen type', () => {
    const state = run(start(), amount('1'), pick('income'), category(SALARY));
    expect(toTransactionInput(state)).toMatchObject({ type: 'income', accountId: CASH, categoryId: SALARY });
  });

  it('shows a transfer its last pair and no category step', () => {
    const state = run(start(), amount('1'), pick('transfer'));
    expect(wizardSteps(state)).toEqual(['amount', 'account']);
    expect(state.step).toBe('account');
    expect(toTransactionInput(state)).toMatchObject({
      accountId: CARD,
      toAccountId: DEPOSIT,
      categoryId: null,
    });
  });

  it('asks for the account when there is no history and more than one candidate', () => {
    const state = run(start(undefined, noHistory), amount('1'), pick('expense'));
    expect(state.step).toBe('account');
    expect(run(state, next).step).toBe('account');
    const picked = run(state, { type: 'pickAccount', id: CASH });
    expect(picked.step).toBe('category');
    expect(run(picked, back).step).toBe('account');
  });

  it('takes the only non-deposit account when there is no history', () => {
    const state = initWizard({ lastUsed: noHistory, accounts: [accounts[0], accounts[2]], today: TODAY });
    expect(state.accounts.expense.accountId).toBe(CARD);
    expect(state.accounts.transfer).toEqual({ accountId: CARD, toAccountId: null });
  });

  it.each(['', '0', '0,', '0,00'])('does not leave the amount step on "%s"', (text) => {
    expect(run(start(), amount(text), pick('expense')).step).toBe('amount');
  });

  it('accepts an amount ending with the separator', () => {
    const state = run(start(), amount('5,'), pick('expense'), category(FOOD));
    expect(toTransactionInput(state)?.amount).toBe(500);
  });

  it('refuses a transfer to the same account', () => {
    const state = run(start(), amount('1'), pick('transfer'), { type: 'pickToAccount', id: CARD });
    expect(canAdvance(state)).toBe(false);
    expect(run(state, next).step).toBe('account');
    expect(toTransactionInput(state)).toBeNull();
  });
});

describe('back', () => {
  it('returns to the amount and keeps everything entered', () => {
    const chosen = run(
      start(),
      { type: 'setDate', date: '2026-03-14' },
      amount('7'),
      pick('expense'),
      { type: 'toggleUnplanned' },
      category(FOOD)
    );
    const first = run(chosen, back);
    expect(first.step).toBe('amount');
    expect(run(first, back)).toEqual(first);
    expect(run(first, pick('expense'))).toEqual(chosen);
    expect(toTransactionInput(chosen)).toMatchObject({ isUnplanned: true, date: '2026-03-14' });
  });

  it('keeps the choices of a type while another one is tried', () => {
    const expense = run(start(), amount('7'), pick('expense'), { type: 'toggleUnplanned' }, { type: 'openAccount' }, { type: 'pickAccount', id: CASH }, category(FOOD));
    const income = run(expense, back, pick('income'), category(SALARY));
    expect(toTransactionInput(income)).toMatchObject({ accountId: CASH, categoryId: SALARY, isUnplanned: false });
    const again = run(income, back, pick('expense'));
    expect(toTransactionInput(again)).toMatchObject({ accountId: CASH, categoryId: FOOD, isUnplanned: true });
  });

  it('returns to the category from an account opened there', () => {
    const opened = run(start(), amount('7'), pick('expense'), { type: 'openAccount' });
    expect(opened.step).toBe('account');
    expect(run(opened, back).step).toBe('category');
    const changed = run(opened, { type: 'pickAccount', id: CASH });
    expect(changed.step).toBe('category');
    expect(run(changed, back).step).toBe('amount');
  });
});

describe('preset', () => {
  it('tops up a deposit from the account used last time', () => {
    const state = start({ type: 'transfer', toAccountId: DEPOSIT });
    expect(state.step).toBe('amount');
    expect(state.accounts.transfer).toEqual({ accountId: CARD, toAccountId: DEPOSIT });
  });

  it('never fills both sides of a transfer with one account', () => {
    expect(start({ type: 'transfer', accountId: DEPOSIT }).accounts.transfer).toEqual({
      accountId: DEPOSIT,
      toAccountId: null,
    });
    expect(start({ type: 'transfer', toAccountId: CARD }).accounts.transfer).toEqual({
      accountId: null,
      toAccountId: CARD,
    });
  });

  it('goes straight to the category for an imported expense', () => {
    const state = start({ type: 'expense', accountId: CASH, amount: 123_450, date: '2026-02-01' });
    expect(wizardSteps(state)).toEqual(['category']);
    expect(state.step).toBe('category');
    expect(toTransactionInput(run(state, category(FOOD)))).toMatchObject({
      amount: 123_450,
      date: '2026-02-01',
      accountId: CASH,
    });
  });

  it('shows a transfer known in full on its accounts', () => {
    const state = start({ type: 'transfer', accountId: CARD, toAccountId: CASH, amount: 100 });
    expect(wizardSteps(state)).toEqual(['account']);
    expect(toTransactionInput(state)).toMatchObject({ amount: 100, accountId: CARD, toAccountId: CASH });
  });

  it('still asks for the type when only the amount is known', () => {
    const state = start({ amount: 1_050 });
    expect(state.step).toBe('amount');
    expect(state.amountText).toBe('10,5');
  });
});

describe('splitByUsage', () => {
  const categories = Array.from({ length: 9 }, (_, i) => ({ id: i + 1 }));
  const ids = (list: { id: number }[]) => list.map((c) => c.id);

  it('puts the six most used first and keeps the usual order for ties and the rest', () => {
    const usage = new Map([[9, 5], [2, 1], [3, 1], [4, 2], [5, 1], [6, 1], [7, 1], [8, 1]]);
    const { frequent, rest } = splitByUsage(categories, usage);
    expect(ids(frequent)).toEqual([9, 4, 2, 3, 5, 6]);
    expect(ids(rest)).toEqual([1, 7, 8]);
  });

  it('has no frequent categories without history', () => {
    expect(splitByUsage(categories, new Map())).toEqual({ frequent: [], rest: categories });
  });
});

describe('suggested amount', () => {
  it('is filled in on the amount step, which stays', () => {
    const state = start({ type: 'transfer', accountId: CARD, toAccountId: DEPOSIT, suggestedAmount: 150_050 });
    expect(state).toMatchObject({ step: 'amount', amountText: '1500,5' });
    expect(toTransactionInput(state)).toMatchObject({ amount: 150_050, accountId: CARD, toAccountId: DEPOSIT });
  });
});

describe('in cash', () => {
  const withdrawal = () => run(start({ type: 'transfer', accountId: DEPOSIT, toAccountId: CASH }), amount('100'), next);

  it('is off, even for a transfer to a cash account, until switched on', () => {
    expect(toTransactionInput(withdrawal())).toMatchObject({ isCash: false });
    expect(toTransactionInput(run(withdrawal(), { type: 'toggleCash' }))).toMatchObject({ isCash: true });
  });

  it('is forgotten when another account is picked', () => {
    expect(toTransactionInput(run(withdrawal(), { type: 'toggleCash' }, { type: 'pickAccount', id: CARD }))).toMatchObject({ isCash: false });
  });
});

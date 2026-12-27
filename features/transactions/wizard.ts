import type { LastUsedAccounts } from '../../db/queries';
import type { NewTransactionInput } from '../../db/writes';
import { toMajorUnits, toMinorUnits } from '../../lib/money';
import { categoryFor, NO_CATEGORY, pickCategory, type CategoryChoice } from './categoryChoice';
import { selectDefaultAccount, type AccountForSelection } from './accountSelection';
import { DECIMAL_SEPARATOR } from './numericKeypadInput';

type TransactionType = NewTransactionInput['type'];
type AccountPair = { accountId: number | null; toAccountId: number | null };

export type WizardStep = 'amount' | 'account' | 'category';

/** Known in advance: a step the preset answers in full is not shown. `amount` is in tiyn. */
export type WizardPreset = {
  type?: TransactionType;
  accountId?: number;
  toAccountId?: number;
  amount?: number;
  /** Filled in, but the amount step stays, so it can be corrected. Tiyn. */
  suggestedAmount?: number;
  date?: string;
};

export type WizardState = {
  step: WizardStep;
  asksAmount: boolean;
  asksAccount: Record<'income' | 'expense', boolean>;
  amountText: string;
  type: TransactionType;
  // Kept per type, so changing the type and changing it back loses nothing.
  accounts: Record<TransactionType, AccountPair>;
  categories: CategoryChoice;
  date: string;
  isUnplanned: boolean;
  isCash: boolean;
};

export type WizardAction =
  | { type: 'setAmount'; text: string }
  | { type: 'pickType'; value: TransactionType }
  | { type: 'pickAccount'; id: number }
  | { type: 'pickToAccount'; id: number }
  | { type: 'pickCategory'; id: number }
  | { type: 'setDate'; date: string }
  | { type: 'toggleUnplanned' }
  | { type: 'toggleCash' }
  | { type: 'openAccount' }
  | { type: 'next' }
  | { type: 'back' };

type WizardDefaults = {
  preset?: WizardPreset;
  lastUsed: LastUsedAccounts;
  accounts: AccountForSelection[];
  today: string;
};

/** Each account: preset, then last used, then the only non-deposit one, then left to the user. */
export function initWizard({ preset = {}, lastUsed, accounts, today }: WizardDefaults): WizardState {
  const only = selectDefaultAccount(accounts);
  const firstExcept = (taken: number | null | undefined, ...ids: (number | null | undefined)[]) =>
    ids.find((id) => id != null && id !== taken) ?? null;

  const single = (type: 'income' | 'expense'): AccountPair => ({
    accountId: preset.accountId ?? lastUsed[type] ?? only,
    toAccountId: null,
  });
  const from = preset.accountId ?? firstExcept(preset.toAccountId, lastUsed.transfer?.accountId, only);
  const to = preset.toAccountId ?? firstExcept(from, lastUsed.transfer?.toAccountId, only);
  const pairs = { income: single('income'), expense: single('expense'), transfer: { accountId: from, toAccountId: to } };

  const amount = preset.amount ?? preset.suggestedAmount;
  const state: WizardState = {
    step: 'amount',
    asksAmount: preset.amount == null || preset.type == null,
    asksAccount: {
      income: pairs.income.accountId == null,
      expense: pairs.expense.accountId == null,
    },
    amountText: amount == null ? '' : String(toMajorUnits(amount)).replace('.', DECIMAL_SEPARATOR),
    type: preset.type ?? 'expense',
    accounts: pairs,
    categories: NO_CATEGORY,
    date: preset.date ?? today,
    isUnplanned: false,
    isCash: false,
  };
  return { ...state, step: wizardSteps(state)[0] };
}

/** The last step's answer completes the transaction: there is no confirmation after it. */
export function wizardSteps(state: WizardState): WizardStep[] {
  const steps: WizardStep[] = [];
  if (state.asksAmount) steps.push('amount');
  if (state.type === 'transfer') return [...steps, 'account'];
  if (state.asksAccount[state.type]) steps.push('account');
  return [...steps, 'category'];
}

export function wizardReducer(state: WizardState, action: WizardAction): WizardState {
  switch (action.type) {
    case 'setAmount':
      return { ...state, amountText: action.text };
    case 'pickType':
      return move({ ...state, type: action.value }, 1);
    case 'pickAccount': {
      // «In cash» was said about the previous account.
      const picked = withAccounts({ ...state, isCash: false }, { accountId: action.id });
      return state.type === 'transfer' ? picked : move(picked, 1);
    }
    case 'pickToAccount':
      return withAccounts(state, { toAccountId: action.id });
    case 'pickCategory':
      return { ...state, categories: pickCategory(state.categories, state.type, action.id) };
    case 'setDate':
      return { ...state, date: action.date };
    case 'toggleUnplanned':
      return { ...state, isUnplanned: !state.isUnplanned };
    case 'toggleCash':
      return { ...state, isCash: !state.isCash };
    case 'openAccount':
      return { ...state, step: 'account' };
    case 'next':
      return move(state, 1);
    case 'back':
      return move(state, -1);
  }
}

/** The step's answer is complete, so the wizard may go on. */
export function canAdvance(state: WizardState): boolean {
  const { accountId, toAccountId } = state.accounts[state.type];
  switch (state.step) {
    case 'amount':
      return parseAmount(state.amountText) != null;
    case 'account':
      return accountId != null && (state.type !== 'transfer' || (toAccountId != null && toAccountId !== accountId));
    case 'category':
      return categoryFor(state.categories, state.type) != null;
  }
}

function move(state: WizardState, by: 1 | -1): WizardState {
  if (by === 1 && !canAdvance(state)) return state;
  const steps = wizardSteps(state);
  const index = steps.indexOf(state.step);
  // The account step opened from the category step is outside the order and returns there.
  if (index === -1) return { ...state, step: 'category' };
  return { ...state, step: steps[index + by] ?? state.step };
}

function withAccounts(state: WizardState, change: Partial<AccountPair>): WizardState {
  return { ...state, accounts: { ...state.accounts, [state.type]: { ...state.accounts[state.type], ...change } } };
}

/** Tiyn, or null while the text is not a positive amount. */
export function parseAmount(text: string): number | null {
  try {
    const amount = toMinorUnits(text.endsWith(DECIMAL_SEPARATOR) ? text.slice(0, -1) : text);
    return amount > 0 ? amount : null;
  } catch {
    return null;
  }
}

/** The transaction to write, or null while something required is missing. */
export function toTransactionInput(state: WizardState): NewTransactionInput | null {
  const { type, date } = state;
  const amount = parseAmount(state.amountText);
  const { accountId, toAccountId } = state.accounts[type];
  const categoryId = categoryFor(state.categories, type);
  if (amount == null || accountId == null) return null;
  if (type === 'transfer' ? toAccountId == null || toAccountId === accountId : categoryId == null) return null;
  return {
    date,
    amount,
    type,
    accountId,
    toAccountId,
    categoryId,
    isUnplanned: type === 'expense' && state.isUnplanned,
    isCash: type === 'transfer' && state.isCash,
  };
}

export const FREQUENT_CATEGORIES = 6;

/** The most used categories first; the rest, and ties, keep their usual order. */
export function splitByUsage<T extends { id: number }>(categories: T[], usage: Map<number, number>) {
  const uses = (c: T) => usage.get(c.id) ?? 0;
  const frequent = categories
    .filter((c) => uses(c) > 0)
    .sort((a, b) => uses(b) - uses(a))
    .slice(0, FREQUENT_CATEGORIES);
  return { frequent, rest: categories.filter((c) => !frequent.includes(c)) };
}

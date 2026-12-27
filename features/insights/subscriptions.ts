import { toDay } from '../deposits/schedule';
import { merchantKey } from '../import/plan';
import { isWithinTenth } from '../recurring/obligations';

export type Expense = {
  id: number;
  date: string; // 'YYYY-MM-DD'
  amount: number;
  accountId: number;
  categoryId: number | null;
  /** Starts with the merchant; the import adds details after « · ». */
  note: string | null;
  /** The live template this expense paid. */
  recurringId: number | null;
};

export type Subscription = {
  name: string;
  /** The latest payment. */
  amount: number;
  yearly: number;
  date: string;
  accountId: number;
  categoryId: number | null;
  /** Its payments, the newest first. */
  transactionIds: number[];
};

const MIN_PAYMENTS = 3;
const MIN_GAP_DAYS = 25;
const MAX_GAP_DAYS = 35;
/** Leaves time to import a statement after the payment; later than that it counts as cancelled. */
const ACTIVE_DAYS = 45;

const merchantOf = (note: string) => note.split(' · ')[0].trim();

/**
 * Chains of one merchant's monthly payments. From the newest payment a chain steps back to the
 * nearest one of a similar amount: when that is not about a month away, the chain ends. So a shop
 * visited every week never makes a chain, while two subscriptions of one merchant make two.
 */
function chainsOf(expenses: Expense[]): Expense[][] {
  const left = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const chains: Expense[][] = [];
  while (left.length > 0) {
    const chain = [left.shift()!];
    for (;;) {
      const current = chain[chain.length - 1];
      const index = left.findIndex((e) => e.date <= current.date && isWithinTenth(e.amount, current.amount));
      if (index < 0) break;
      const gap = toDay(current.date) - toDay(left[index].date);
      if (gap < MIN_GAP_DAYS || gap > MAX_GAP_DAYS) break;
      chain.push(...left.splice(index, 1));
    }
    chains.push(chain);
  }
  return chains;
}

/** `neverPaid`: live templates without payments; nothing but category and amount ties them to a chain. */
export function findSubscriptions(
  expenses: Expense[],
  neverPaid: { amount: number; categoryId: number }[],
  today: string
): Subscription[] {
  const byMerchant = new Map<string, Expense[]>();
  for (const e of expenses) {
    const key = merchantKey(merchantOf(e.note ?? ''));
    if (!key || e.amount <= 0) continue;
    byMerchant.set(key, [...(byMerchant.get(key) ?? []), e]);
  }

  const isMandatory = (chain: Expense[]) =>
    chain.some((e) => e.recurringId != null) ||
    neverPaid.some((t) => t.categoryId === chain[0].categoryId && isWithinTenth(chain[0].amount, t.amount));

  return [...byMerchant.values()]
    .flatMap(chainsOf)
    .filter((chain) => chain.length >= MIN_PAYMENTS && toDay(today) - toDay(chain[0].date) <= ACTIVE_DAYS && !isMandatory(chain))
    .map((chain) => {
      const { note, amount, date, accountId, categoryId } = chain[0];
      return { name: merchantOf(note!), amount, yearly: amount * 12, date, accountId, categoryId, transactionIds: chain.map((e) => e.id) };
    })
    .sort((a, b) => b.yearly - a.yearly);
}

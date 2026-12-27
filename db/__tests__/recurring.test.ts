import { eq } from 'drizzle-orm';
import { createTestDb } from './helpers/testDb';
import { accounts, categories, recurringExpenses, recurringPayments, transactions } from '../schema';
import { getObligations, getPlanVsActual, lastUsedAccounts, monthlyObligations } from '../queries';
import {
  CategoryInUseError,
  createRecurring,
  createTransaction,
  deleteCategory,
  deleteTransaction,
  InsufficientFundsError,
  payRecurring,
  unpayRecurring,
  updateRecurring,
  updateTransaction,
} from '../writes';

const TODAY = '2026-03-20';
const MONTH = '2026-03';
const RENT = 150_000_00;

async function setup() {
  const db = await createTestDb();
  const [card, deposit] = db
    .insert(accounts)
    .values([
      { name: 'Card', type: 'card' },
      { name: 'Deposit', type: 'deposit' },
    ])
    .returning()
    .all();
  const [housing] = db.insert(categories).values({ name: 'Housing', type: 'expense' }).returning().all();
  const template = { name: 'Rent', amount: RENT, dayOfMonth: 5, accountId: card.id, categoryId: housing.id };
  const rentId = await createRecurring(db, template);
  db.update(recurringExpenses).set({ createdAt: '2026-02-15 12:00:00' }).run();

  const paidAmount = async (month = MONTH) => (await getObligations(db, month)).find((o) => o.id === rentId)?.paidAmount;
  const spent = () => db.select().from(transactions).all();
  const links = () => db.select().from(recurringPayments).all();
  return { db, card, deposit, housing, template, rentId, paidAmount, spent, links };
}

describe('payRecurring', () => {
  it('writes an expense from the template, dated today, and marks the month', async () => {
    const { db, card, housing, rentId, paidAmount, spent } = await setup();
    expect(await paidAmount()).toBeNull();

    const id = await payRecurring(db, rentId, MONTH, TODAY);
    expect(spent()).toEqual([
      expect.objectContaining({
        id,
        date: TODAY,
        amount: RENT,
        type: 'expense',
        accountId: card.id,
        categoryId: housing.id,
        note: 'Rent',
        source: 'manual',
      }),
    ]);
    expect(await paidAmount()).toBe(RENT);
  });

  it('does not pay the same month twice, but pays the next one', async () => {
    const { db, rentId, spent } = await setup();
    const first = await payRecurring(db, rentId, MONTH, TODAY);
    expect(await payRecurring(db, rentId, MONTH, TODAY)).toBe(first);
    expect(spent()).toHaveLength(1);

    await payRecurring(db, rentId, '2026-04', TODAY);
    expect(spent()).toHaveLength(2);
  });

  it('counts once in the category', async () => {
    const { db, housing, rentId } = await setup();
    await payRecurring(db, rentId, MONTH, TODAY);
    const row = (await getPlanVsActual(db, MONTH)).find((r) => r.categoryId === housing.id);
    expect(row).toMatchObject({ actual: RENT, unplannedActual: 0 });
  });

  it('does not become the default account of the next expense', async () => {
    const { db, card, rentId } = await setup();
    const [cash] = db.insert(accounts).values({ name: 'Cash', type: 'cash' }).returning().all();
    await payRecurring(db, rentId, '2026-02', TODAY);
    expect((await lastUsedAccounts(db)).expense).toBeNull();

    await createTransaction(db, { date: TODAY, amount: 100, type: 'expense', accountId: cash.id }, TODAY);
    await payRecurring(db, rentId, MONTH, TODAY);
    expect((await lastUsedAccounts(db)).expense).toBe(cash.id);

    await createTransaction(db, { date: TODAY, amount: 100, type: 'expense', accountId: card.id }, TODAY);
    expect((await lastUsedAccounts(db)).expense).toBe(card.id);
  });

  it('leaves neither an expense nor a mark when a deposit refuses', async () => {
    const { db, deposit, template, spent, links } = await setup();
    const id = await createRecurring(db, { ...template, accountId: deposit.id });
    await expect(payRecurring(db, id, MONTH, TODAY)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(spent()).toHaveLength(0);
    expect(links()).toHaveLength(0);
  });
});

describe('taking a payment back', () => {
  it('unpayRecurring removes the expense and the mark, and is safe to repeat', async () => {
    const { db, rentId, paidAmount, spent, links } = await setup();
    await payRecurring(db, rentId, '2026-02', TODAY);
    await payRecurring(db, rentId, MONTH, TODAY);
    await unpayRecurring(db, rentId, MONTH, TODAY);
    await unpayRecurring(db, rentId, MONTH, TODAY);
    expect(await paidAmount()).toBeNull();
    expect(await paidAmount('2026-02')).toBe(RENT);
    expect(spent()).toHaveLength(1);
    expect(links()).toHaveLength(1);
  });

  it('deleting the transaction clears the mark, and the month can be paid again', async () => {
    const { db, rentId, paidAmount, links } = await setup();
    await deleteTransaction(db, await payRecurring(db, rentId, MONTH, TODAY), TODAY);
    expect(links()).toHaveLength(0);
    expect(await paidAmount()).toBeNull();
    await payRecurring(db, rentId, MONTH, TODAY);
    expect(await paidAmount()).toBe(RENT);
  });
});

describe('editing the paid transaction', () => {
  it('keeps the mark when the amount and date change', async () => {
    const { db, card, housing, rentId, paidAmount } = await setup();
    const id = await payRecurring(db, rentId, MONTH, TODAY);
    const edit = { date: '2026-04-01', amount: RENT + 500, type: 'expense' as const, accountId: card.id, categoryId: housing.id };
    await updateTransaction(db, id, edit, TODAY);
    expect(await paidAmount()).toBe(RENT + 500);
  });

  it('drops the mark when it is no longer an expense', async () => {
    const { db, card, rentId, paidAmount, spent } = await setup();
    const id = await payRecurring(db, rentId, MONTH, TODAY);
    await updateTransaction(db, id, { date: TODAY, amount: RENT, type: 'income', accountId: card.id }, TODAY);
    expect(await paidAmount()).toBeNull();
    expect(spent()).toHaveLength(1);
  });
});

describe('getObligations', () => {
  it('starts in the month the template was created', async () => {
    const { db } = await setup();
    expect(await getObligations(db, '2026-01')).toEqual([]);
    expect(await getObligations(db, '2026-02')).toHaveLength(1);
  });

  it('shows an archived template only in the months it was paid for', async () => {
    const { db, rentId } = await setup();
    await payRecurring(db, rentId, MONTH, TODAY);
    await updateRecurring(db, rentId, { isArchived: true });
    expect(await getObligations(db, MONTH)).toHaveLength(1);
    expect(await getObligations(db, '2026-02')).toEqual([]);
    expect(await getObligations(db, '2026-04')).toEqual([]);
  });
});

describe('templates', () => {
  it('monthlyObligations sums the live ones', async () => {
    const { db, template, rentId } = await setup();
    await createRecurring(db, { ...template, name: 'Phone', amount: 5_000_00 });
    expect(await monthlyObligations(db)).toBe(RENT + 5_000_00);
    await updateRecurring(db, rentId, { isArchived: true });
    expect(await monthlyObligations(db)).toBe(5_000_00);
  });

  it('a new template amount leaves past payments alone', async () => {
    const { db, rentId, paidAmount } = await setup();
    await payRecurring(db, rentId, MONTH, TODAY);
    await updateRecurring(db, rentId, { amount: 1 });
    expect(await paidAmount()).toBe(RENT);
  });

  it('keep their category from being deleted', async () => {
    const { db, housing } = await setup();
    await expect(deleteCategory(db, housing.id)).rejects.toMatchObject({ recurringCount: 1 });
    await expect(deleteCategory(db, housing.id)).rejects.toBeInstanceOf(CategoryInUseError);
    expect(db.select().from(categories).where(eq(categories.id, housing.id)).get()).toBeDefined();
  });

  it('refuse a day outside 1–31 and a zero amount', async () => {
    const { db, template } = await setup();
    await expect(createRecurring(db, { ...template, dayOfMonth: 32 })).rejects.toThrow();
    await expect(createRecurring(db, { ...template, amount: 0 })).rejects.toThrow();
  });
});
